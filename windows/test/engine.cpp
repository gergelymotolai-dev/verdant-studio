/* A stand-in for Microsoft Edge WebView2, to test VerdantStudio.exe under Wine, where the real engine does not run. It has the start function and the COM interfaces of the real one (compiled from
 * Microsoft's own WebView2.h, so a call that goes to the wrong place shows), raises its events from the message loop as the real one does, and hands everything on to windows/test/run.js,
 * which plays the browser with a real Chromium. What the real engine does differently from its description, this one cannot show.
 *
 * Both sides send lines: a word, then values without spaces; texts are base64 of UTF-8. ENGINE_PORT is the port of run.js, ENGINE_FAIL=environment:0x… or controller:0x… lets that step fail, with :1 behind
 * it only once (call:0x… fails at once, without a word to the handler; 0x0 means that it works but hands out nothing), ENGINE_WAIT=1500 makes the window of the engine come after 1.5 s, and with
 * ENGINE_TWICE=1 it calls the handlers a second time with nothing in its hands, as version 117.0.2045.36 did. Where Microsoft's description or the experience of others warns of something, it sends a line
 * “todo …”, which fails the test. */
#include <winsock2.h>
#include <windows.h>
#include <shlwapi.h>
#include <stdio.h>
#include <deque>
#include <map>
#include <string>
#include <vector>
#include "WebView2.h"
#include "stubs.h"   // made by build.py: every method of the interfaces, answering “not there” and telling run.js its name

typedef std::string S;
static SOCKET line = INVALID_SOCKET;
static CRITICAL_SECTION lock;
static HWND ears;   // a hidden window on the program's thread: here the lines from run.js come in

static S b64(const void *at, size_t n) {
  static const char *A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const BYTE *p = (const BYTE *)at; S o; o.reserve(n * 4 / 3 + 4);
  for (size_t i = 0; i < n; i += 3) {
    unsigned v = p[i] << 16 | (i + 1 < n ? p[i + 1] << 8 : 0) | (i + 2 < n ? p[i + 2] : 0);
    o += A[v >> 18]; o += A[v >> 12 & 63]; o += i + 1 < n ? A[v >> 6 & 63] : '='; o += i + 2 < n ? A[v & 63] : '=';
  }
  return o;
}
static S un64(const S &s) {
  S o; unsigned v = 0; int b = 0;
  for (char c : s) {
    int d = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52 : c == '+' ? 62 : c == '/' ? 63 : -1;
    if (d < 0) break;
    v = v << 6 | d; b += 6; if (b >= 8) { b -= 8; o += (char)(v >> b & 255); }
  }
  return o;
}
static S narrow(const wchar_t *w) { if (!w) return ""; int n = WideCharToMultiByte(CP_UTF8, 0, w, -1, nullptr, 0, nullptr, nullptr); S s(n, 0); WideCharToMultiByte(CP_UTF8, 0, w, -1, &s[0], n, nullptr, nullptr); s.resize(n - 1); return s; }
static std::wstring wide(const S &s) { int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), s.size(), nullptr, 0); std::wstring w(n, 0); MultiByteToWideChar(CP_UTF8, 0, s.data(), s.size(), &w[0], n); return w; }
static S text(const wchar_t *w) { S s = narrow(w); return b64(s.data(), s.size()); }
static wchar_t *com(const std::wstring &w) { wchar_t *p = (wchar_t *)CoTaskMemAlloc((w.size() + 1) * 2); memcpy(p, w.c_str(), (w.size() + 1) * 2); return p; }

static DWORD owner;   // “all WebView2 objects are single threaded”
static void put(const S &s) {
  EnterCriticalSection(&lock);
  S t = (owner && owner != GetCurrentThreadId() ? "todo from-another-thread-" + s.substr(0, s.find(' ')) + "\n" : S()) + s + "\n";
  for (size_t i = 0; i < t.size();) { int k = send(line, t.data() + i, (int)(t.size() - i), 0); if (k <= 0) break; i += k; }
  LeaveCriticalSection(&lock);
}
HRESULT todo(const char *what) { put(S("todo ") + what); return E_NOTIMPL; }
template <class T> static T *hold(T *p) { if (p) p->AddRef(); return p; }
static const HRESULT DEAD = HRESULT_FROM_WIN32(ERROR_INVALID_STATE);   // the answer to every call after the end
static int inside;   // an event is on its way: the program must not close the engine now, and not wait for anything
static const UINT PROBE = WM_APP + 9;   // sent to itself with every event: when it arrives before the event has returned, somebody goes on with messages in there
struct Inside { Inside() { if (!inside++) PostMessageW(ears, PROBE, 0, 0); } ~Inside() { inside--; } };
template <class H> static H *listener(H *h, REFIID i) {   // the real one asks a handler whether it is one
  void *q = nullptr;
  if (!h || FAILED(h->QueryInterface(i, &q)) || q != (void *)h) { put("todo not-the-handler-it-should-be"); return hold(h); }
  return h;   // with the reference of QueryInterface
}

/* counts references like a real object and knows its interfaces */
#define COUNTED(LEAF) \
  LONG refs = 1; \
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refs); } \
  ULONG STDMETHODCALLTYPE Release() override { LONG n = InterlockedDecrement(&refs); if (n < 0) put("todo too-many-releases-of-" #LEAF); if (!n) delete this; return n; } \
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID i, void **p) override { if (IsEqualIID(i, IID_IUnknown) || Stub_##LEAF::knows(i)) { AddRef(); *p = this; return S_OK; } *p = nullptr; return E_NOINTERFACE; } \
  virtual ~LEAF##_() {}
#define CLASS(LEAF) struct LEAF##_ : Stub_##LEAF { COUNTED(LEAF)

template <class H> struct List {   // the listeners of one event
  std::map<INT64, H *> all; INT64 next = 1;
  HRESULT add(H *h, EventRegistrationToken *t, REFIID i) { if (!h || !t) return E_POINTER; t->value = next; all[next++] = listener(h, i); return S_OK; }
  HRESULT remove(EventRegistrationToken t) { auto i = all.find(t.value); if (i != all.end()) { i->second->Release(); all.erase(i); } return S_OK; }
  template <class... A> void raise(A... a) { Inside in; auto now = all; for (auto &x : now) hold(x.second); for (auto &x : now) { x.second->Invoke(a...); x.second->Release(); } }
};
#define EVENT(NAME, H) List<H> on##NAME; \
  HRESULT STDMETHODCALLTYPE add_##NAME(H *h, EventRegistrationToken *t) override { return on##NAME.add(h, t, IID_##H); } \
  HRESULT STDMETHODCALLTYPE remove_##NAME(EventRegistrationToken t) override { return on##NAME.remove(t); }

static bool late();
CLASS(ICoreWebView2Settings8)
  #define SWITCH(NAME) HRESULT STDMETHODCALLTYPE put_##NAME(BOOL v) override { if (late()) put("todo a-setting-after-the-first-page"); put(S("set " #NAME " ") + (v ? "1" : "0")); return S_OK; }
  SWITCH(IsScriptEnabled) SWITCH(IsWebMessageEnabled) SWITCH(AreDefaultScriptDialogsEnabled) SWITCH(IsStatusBarEnabled) SWITCH(AreDevToolsEnabled) SWITCH(AreDefaultContextMenusEnabled)
  SWITCH(AreHostObjectsAllowed) SWITCH(IsZoomControlEnabled) SWITCH(IsBuiltInErrorPageEnabled) SWITCH(AreBrowserAcceleratorKeysEnabled) SWITCH(IsPasswordAutosaveEnabled) SWITCH(IsGeneralAutofillEnabled)
  SWITCH(IsPinchZoomEnabled) SWITCH(IsSwipeNavigationEnabled) SWITCH(IsReputationCheckingRequired)
};
CLASS(ICoreWebView2WebResourceRequest)
  std::wstring uri, method;
  HRESULT STDMETHODCALLTYPE get_Uri(LPWSTR *u) override { *u = com(uri); return S_OK; }
  HRESULT STDMETHODCALLTYPE get_Method(LPWSTR *u) override { *u = com(method); return S_OK; }
};
CLASS(ICoreWebView2WebResourceResponse)
  IStream *body = nullptr; int code = 0; std::wstring reason, headers;
  HRESULT STDMETHODCALLTYPE get_Content(IStream **s) override { *s = hold(body); return S_OK; }
};
CLASS(ICoreWebView2WebResourceRequestedEventArgs)
  ICoreWebView2WebResourceRequest_ *request = nullptr; ICoreWebView2WebResourceResponse_ *response = nullptr;
  HRESULT STDMETHODCALLTYPE get_Request(ICoreWebView2WebResourceRequest **r) override { *r = hold(request); return S_OK; }
  HRESULT STDMETHODCALLTYPE put_Response(ICoreWebView2WebResourceResponse *r) override { response = (ICoreWebView2WebResourceResponse_ *)hold(r); return S_OK; }
};
CLASS(ICoreWebView2File)
  std::wstring path;
  HRESULT STDMETHODCALLTYPE get_Path(LPWSTR *s) override { *s = com(path); return S_OK; }
};
CLASS(ICoreWebView2ObjectCollectionView)
  std::vector<ICoreWebView2File_ *> all;
  HRESULT STDMETHODCALLTYPE get_Count(UINT32 *n) override { *n = (UINT32)all.size(); return S_OK; }
  HRESULT STDMETHODCALLTYPE GetValueAtIndex(UINT32 i, IUnknown **o) override { if (i >= all.size()) return E_INVALIDARG; *o = hold(all[i]); return S_OK; }
};
CLASS(ICoreWebView2WebMessageReceivedEventArgs2)
  std::wstring message, source = L"https://verdant-studio.localhost/"; ICoreWebView2ObjectCollectionView_ *files = nullptr;   // the files that postMessageWithAdditionalObjects hands over
  HRESULT STDMETHODCALLTYPE get_AdditionalObjects(ICoreWebView2ObjectCollectionView **o) override { *o = hold(files); return S_OK; }
  HRESULT STDMETHODCALLTYPE get_Source(LPWSTR *s) override { *s = com(source); return S_OK; }
  HRESULT STDMETHODCALLTYPE TryGetWebMessageAsString(LPWSTR *s) override { *s = com(message); return S_OK; }
};
CLASS(ICoreWebView2NavigationStartingEventArgs)
  std::wstring uri; BOOL cancel = FALSE;
  HRESULT STDMETHODCALLTYPE get_Uri(LPWSTR *u) override { *u = com(uri); return S_OK; }
  HRESULT STDMETHODCALLTYPE put_Cancel(BOOL v) override { cancel = v; return S_OK; }
};
CLASS(ICoreWebView2NavigationCompletedEventArgs)
  BOOL ok = TRUE; COREWEBVIEW2_WEB_ERROR_STATUS status = COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT;
  HRESULT STDMETHODCALLTYPE get_IsSuccess(BOOL *v) override { *v = ok; return S_OK; }
  HRESULT STDMETHODCALLTYPE get_WebErrorStatus(COREWEBVIEW2_WEB_ERROR_STATUS *v) override { *v = ok ? COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN : status; return S_OK; }
};
CLASS(ICoreWebView2NewWindowRequestedEventArgs)
  std::wstring uri; BOOL handled = FALSE;
  HRESULT STDMETHODCALLTYPE get_Uri(LPWSTR *u) override { *u = com(uri); return S_OK; }
  HRESULT STDMETHODCALLTYPE put_Handled(BOOL v) override { handled = v; return S_OK; }
};
CLASS(ICoreWebView2PermissionRequestedEventArgs)
  COREWEBVIEW2_PERMISSION_STATE state = COREWEBVIEW2_PERMISSION_STATE_DEFAULT;
  HRESULT STDMETHODCALLTYPE get_PermissionKind(COREWEBVIEW2_PERMISSION_KIND *k) override { *k = COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ; return S_OK; }
  HRESULT STDMETHODCALLTYPE put_State(COREWEBVIEW2_PERMISSION_STATE v) override { state = v; return S_OK; }
};
CLASS(ICoreWebView2ProcessFailedEventArgs2)
  COREWEBVIEW2_PROCESS_FAILED_KIND kind = COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
  HRESULT STDMETHODCALLTYPE get_ProcessFailedKind(COREWEBVIEW2_PROCESS_FAILED_KIND *k) override { *k = kind; return S_OK; }
  HRESULT STDMETHODCALLTYPE get_Reason(COREWEBVIEW2_PROCESS_FAILED_REASON *r) override { *r = COREWEBVIEW2_PROCESS_FAILED_REASON_CRASHED; return S_OK; }
  HRESULT STDMETHODCALLTYPE get_ExitCode(int *c) override { *c = -1073741819; return S_OK; }
};
CLASS(ICoreWebView2BrowserProcessExitedEventArgs)
  HRESULT STDMETHODCALLTYPE get_BrowserProcessExitKind(COREWEBVIEW2_BROWSER_PROCESS_EXIT_KIND *k) override { *k = COREWEBVIEW2_BROWSER_PROCESS_EXIT_KIND_NORMAL; return S_OK; }
  HRESULT STDMETHODCALLTYPE get_BrowserProcessId(UINT32 *v) override { *v = 1; return S_OK; }
};
CLASS(ICoreWebView2AcceleratorKeyPressedEventArgs)
  UINT key = 0; COREWEBVIEW2_KEY_EVENT_KIND kind = COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN; BOOL handled = FALSE, held = FALSE;
  HRESULT STDMETHODCALLTYPE get_KeyEventKind(COREWEBVIEW2_KEY_EVENT_KIND *k) override { *k = kind; return S_OK; }
  HRESULT STDMETHODCALLTYPE get_VirtualKey(UINT *k) override { *k = key; return S_OK; }
  HRESULT STDMETHODCALLTYPE get_PhysicalKeyStatus(COREWEBVIEW2_PHYSICAL_KEY_STATUS *s) override { *s = {}; s->WasKeyDown = held; return S_OK; }
  HRESULT STDMETHODCALLTYPE put_Handled(BOOL v) override { handled = v; return S_OK; }
};

enum { LINE = WM_APP, ENV, CTL, SCRIPT };
struct ICoreWebView2_4_;
static ICoreWebView2_4_ *web;
CLASS(ICoreWebView2_4)
  std::wstring title; std::map<int, ICoreWebView2ExecuteScriptCompletedHandler *> waiting; int scripts = 0; std::vector<std::wstring> filters; bool closed = false;
  HRESULT STDMETHODCALLTYPE get_Settings(ICoreWebView2Settings **s) override { *s = new ICoreWebView2Settings8_; return S_OK; }
  HRESULT STDMETHODCALLTYPE get_DocumentTitle(LPWSTR *t) override { *t = com(title); return S_OK; }
  HRESULT STDMETHODCALLTYPE Navigate(LPCWSTR u) override { if (closed) return DEAD; if (scriptDone) put("todo Navigate-before-the-script-is-ready"); shown = true; put("goto " + narrow(u)); return S_OK; }
  HRESULT STDMETHODCALLTYPE Reload() override { if (closed) return DEAD; put("reload"); return S_OK; }
  ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler *scriptDone = nullptr;   // “you must wait for the completion handler to finish before the injected script is ready to run”
  HRESULT STDMETHODCALLTYPE AddScriptToExecuteOnDocumentCreated(LPCWSTR s, ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler *h) override {
    if (!h) put("todo script-without-waiting-for-it");
    put("script " + text(s)); scriptDone = listener(h, IID_ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler); PostMessageW(ears, SCRIPT, 0, (LPARAM)hold(this)); return S_OK;
  }
  HRESULT STDMETHODCALLTYPE ExecuteScript(LPCWSTR s, ICoreWebView2ExecuteScriptCompletedHandler *h) override { if (closed) return DEAD; waiting[++scripts] = hold(h); put("eval " + std::to_string(scripts) + " " + text(s)); return S_OK; }
  HRESULT STDMETHODCALLTYPE PostWebMessageAsString(LPCWSTR s) override { if (closed) { put("todo after-Close-PostWebMessageAsString"); return DEAD; } if (!listens) put("todo a-message-that-nobody-hears-" + narrow(s).substr(0, 12)); put("post " + text(s)); return S_OK; }
  bool listens = false, shown = false;   // the page that is there has said something; the first page was asked for
  HRESULT STDMETHODCALLTYPE AddWebResourceRequestedFilter(LPCWSTR f, COREWEBVIEW2_WEB_RESOURCE_CONTEXT) override { if (closed) return DEAD; filters.push_back(f); return S_OK; }
  EVENT(WebResourceRequested, ICoreWebView2WebResourceRequestedEventHandler) EVENT(WebMessageReceived, ICoreWebView2WebMessageReceivedEventHandler) EVENT(NavigationStarting, ICoreWebView2NavigationStartingEventHandler)
  EVENT(NavigationCompleted, ICoreWebView2NavigationCompletedEventHandler) EVENT(NewWindowRequested, ICoreWebView2NewWindowRequestedEventHandler) EVENT(PermissionRequested, ICoreWebView2PermissionRequestedEventHandler)
  EVENT(DocumentTitleChanged, ICoreWebView2DocumentTitleChangedEventHandler) EVENT(ProcessFailed, ICoreWebView2ProcessFailedEventHandler)
};
static bool late() { return web && web->shown; }
static HWND child; static std::vector<BYTE> frame; static int frameW, frameH;
static void aborted();
static LRESULT CALLBACK childProc(HWND w, UINT m, WPARAM a, LPARAM b) {   // shows the last picture of the page that run.js has sent
  if (m == WM_PAINT) {
    PAINTSTRUCT p; HDC d = BeginPaint(w, &p);
    BITMAPINFO i = {}; i.bmiHeader = { sizeof(BITMAPINFOHEADER), frameW, -frameH, 1, 32, BI_RGB, 0, 0, 0, 0, 0 };
    if (frameW) SetDIBitsToDevice(d, 0, 0, frameW, frameH, 0, 0, 0, frameH, frame.data(), &i, DIB_RGB_COLORS);
    EndPaint(w, &p); return 0;
  }
  if (m == WM_SETFOCUS) put("focused");
  if (m == WM_DESTROY && GetWindowLongPtrW(w, GWLP_USERDATA)) aborted();
  return DefWindowProcW(w, m, a, b);
}
CLASS(ICoreWebView2Controller4)
  HWND parent = nullptr; ICoreWebView2_4_ *mine = web;
  struct Last { ICoreWebView2_4_ *w; ~Last() { if (!w->closed) put("todo let-go-of-without-Close"); } } last { web };
  bool dead(const char *what) { if (mine->closed) put(S("todo after-Close-") + what); return mine->closed; }
  HRESULT STDMETHODCALLTYPE get_CoreWebView2(ICoreWebView2 **w) override { *w = hold(web); return S_OK; }
  HRESULT STDMETHODCALLTYPE put_Bounds(RECT r) override { if (dead("put_Bounds")) return DEAD; SetWindowPos(child, nullptr, r.left, r.top, r.right - r.left, r.bottom - r.top, SWP_NOZORDER | SWP_NOACTIVATE); put("bounds " + std::to_string(r.left) + " " + std::to_string(r.top) + " " + std::to_string(r.right) + " " + std::to_string(r.bottom)); return S_OK; }
  HRESULT STDMETHODCALLTYPE put_IsVisible(BOOL v) override { if (dead("put_IsVisible")) return DEAD; ShowWindow(child, v ? SW_SHOWNA : SW_HIDE); put(S("visible ") + (v ? "1" : "0")); return S_OK; }
  HRESULT STDMETHODCALLTYPE put_ZoomFactor(double z) override { put("zoom " + std::to_string(z)); return S_OK; }
  HRESULT STDMETHODCALLTYPE put_DefaultBackgroundColor(COREWEBVIEW2_COLOR c) override { char t[40]; snprintf(t, 40, "background %d %d %d %d", c.A, c.R, c.G, c.B); put(t); return S_OK; }
  HRESULT STDMETHODCALLTYPE put_AllowExternalDrop(BOOL v) override { put(S("set AllowExternalDrop ") + (v ? "1" : "0")); return S_OK; }
  HRESULT STDMETHODCALLTYPE MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON) override { if (dead("MoveFocus")) return DEAD; if (!IsWindowEnabled(parent)) { put("todo focus-into-a-disabled-window"); return E_INVALIDARG; } put("keyboard"); SetFocus(child); return S_OK; }
  HRESULT STDMETHODCALLTYPE NotifyParentWindowPositionChanged() override { if (dead("NotifyParentWindowPositionChanged")) return DEAD; put("moved"); return S_OK; }
  HRESULT STDMETHODCALLTYPE Close() override { if (inside) put("todo closed-inside-an-event"); if (web && !web->waiting.empty()) put("todo closed-while-a-script-is-open"); if (web && !web->closed) { web->closed = true; put("close"); DestroyWindow(child); child = nullptr; } return S_OK; }
  EVENT(AcceleratorKeyPressed, ICoreWebView2AcceleratorKeyPressedEventHandler) EVENT(GotFocus, ICoreWebView2FocusChangedEventHandler)
};
static ICoreWebView2Controller4_ *ctl;

static bool twice() { return GetEnvironmentVariableA("ENGINE_TWICE", nullptr, 0) > 0; }
static std::wstring where;   // the folder for its data
static bool fails(const char *step, HRESULT &hr) {
  char t[80] = ""; size_t n = strlen(step);
  if (FILE *f = strcmp(step, "environment") ? nullptr : _wfopen((where + L"\\EBWebView\\damaged").c_str(), L"rb")) { fread(t, 1, 19, f); fclose(f); hr = (HRESULT)strtoul(t, nullptr, 16); return true; }   // run.js has put this there: a folder that no engine starts with
  GetEnvironmentVariableA("ENGINE_FAIL", t, 80);
  if (strncmp(t, step, n) || t[n] != ':') return false;
  static int times; char *end;
  hr = (HRESULT)strtoul(t + n + 1, &end, 16);
  return *end != ':' || times++ < atoi(end + 1);
}
struct ICoreWebView2Environment5_;
static ICoreWebView2Environment5_ *env;   // without a reference: it lives as long as the program wants it to
struct ICoreWebView2Environment5_ : Stub_ICoreWebView2Environment5 { LONG refs = 1;
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refs); }
  ULONG STDMETHODCALLTYPE Release() override { LONG n = InterlockedDecrement(&refs); if (n < 0) put("todo too-many-releases-of-the-environment"); if (!n) { if (env == this) env = nullptr; delete this; } return n; }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID i, void **p) override { if (IsEqualIID(i, IID_IUnknown) || Stub_ICoreWebView2Environment5::knows(i)) { AddRef(); *p = this; return S_OK; } *p = nullptr; return E_NOINTERFACE; }
  virtual ~ICoreWebView2Environment5_() {}
  EVENT(BrowserProcessExited, ICoreWebView2BrowserProcessExitedEventHandler)
  HRESULT STDMETHODCALLTYPE get_BrowserVersionString(LPWSTR *v) override { *v = com(L"117.0.2045.28"); return S_OK; }
  HRESULT STDMETHODCALLTYPE CreateWebResourceResponse(IStream *s, int code, LPCWSTR reason, LPCWSTR headers, ICoreWebView2WebResourceResponse **r) override {
    auto o = new ICoreWebView2WebResourceResponse_; o->body = hold(s); o->code = code; o->reason = reason ? reason : L""; o->headers = headers ? headers : L""; *r = o; return S_OK;
  }
  HRESULT STDMETHODCALLTYPE CreateCoreWebView2Controller(HWND parent, ICoreWebView2CreateCoreWebView2ControllerCompletedHandler *h) override;
};
static ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *envDone; static ICoreWebView2CreateCoreWebView2ControllerCompletedHandler *ctlDone; static HWND ctlParent, unborn;
HRESULT ICoreWebView2Environment5_::CreateCoreWebView2Controller(HWND parent, ICoreWebView2CreateCoreWebView2ControllerCompletedHandler *h) {
  char t[20] = "0"; GetEnvironmentVariableA("ENGINE_WAIT", t, 20);
  if (!IsWindowVisible(parent)) { put("todo engine-in-an-invisible-window"); return HRESULT_FROM_WIN32(ERROR_INVALID_WINDOW_HANDLE); }
  ctlDone = listener(h, IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler); ctlParent = parent;
  unborn = CreateWindowExW(0, L"StandInEngine", L"", WS_CHILD, 0, 0, 0, 0, parent, nullptr, GetModuleHandleW(nullptr), nullptr); SetWindowLongPtrW(unborn, GWLP_USERDATA, 1);
  SetTimer(ears, CTL, atoi(t), nullptr);
  return S_OK;
}
static void aborted() {   // “If parentWindow is destroyed before the creation is finished, the handler is invoked with E_ABORT before DestroyWindow returns”
  if (auto h = ctlDone) { ctlDone = nullptr; KillTimer(ears, CTL); put("aborted"); { Inside in; h->Invoke(E_ABORT, nullptr); } h->Release(); }
}

static std::vector<S> words(const S &s) { std::vector<S> v; size_t i = 0; for (;;) { size_t j = s.find(' ', i); v.push_back(s.substr(i, j == S::npos ? j : j - i)); if (j == S::npos) return v; i = j + 1; } }
static void got(const S &s) {   // a line from run.js becomes an event
  std::vector<S> w = words(s); const S &k = w[0];
  if (k == "message") { auto a = new ICoreWebView2WebMessageReceivedEventArgs2_; a->message = wide(un64(w[1])); web->listens = true; if (w.size() > 2) a->source = wide(un64(w[2])); if (w.size() > 3) { a->files = new ICoreWebView2ObjectCollectionView_; for (size_t i = 3; i < w.size(); i++) { auto f = new ICoreWebView2File_; f->path = wide(un64(w[i])); a->files->all.push_back(f); } } web->onWebMessageReceived.raise(web, a); a->Release(); }
  else if (k == "evaled") { auto i = web->waiting.find(atoi(w[1].c_str())); if (i != web->waiting.end()) { auto h = i->second; web->waiting.erase(i); if (h) { Inside in; h->Invoke(S_OK, wide(un64(w[2])).c_str()); h->Release(); } } }
  else if (k == "request") {
    auto a = new ICoreWebView2WebResourceRequestedEventArgs_; a->request = new ICoreWebView2WebResourceRequest_; a->request->uri = wide(un64(w[2])); a->request->method = L"GET";
    bool heard = false; for (auto &f : web->filters) if (PathMatchSpecW(a->request->uri.c_str(), f.c_str())) heard = true;
    if (heard) web->onWebResourceRequested.raise(web, a);
    if (auto r = a->response) {
      S body; char t[65536]; ULONG n = 0;
      while (r->body && SUCCEEDED(r->body->Read(t, sizeof t, &n)) && n) body.append(t, n);
      put("response " + w[1] + " " + std::to_string(r->code) + " " + text(r->headers.c_str()) + " " + b64(body.data(), body.size())); r->Release();
    } else put("response " + w[1] + " 0  ");
    a->request->Release(); a->Release();
  }
  else if (k == "starting") {
    auto a = new ICoreWebView2NavigationStartingEventArgs_; a->uri = wide(un64(w[2])); web->onNavigationStarting.raise(web, a); put("started " + w[1] + (a->cancel ? " 0" : " 1"));
    if (a->cancel) { auto c = new ICoreWebView2NavigationCompletedEventArgs_; c->ok = FALSE; c->status = COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED; web->onNavigationCompleted.raise(web, c); c->Release(); }   // “a cancelled navigation will fire a NavigationCompleted event”
    else web->listens = false;
    a->Release();
  }
  else if (k == "completed") { auto a = new ICoreWebView2NavigationCompletedEventArgs_; a->ok = w[1] == "1"; if (w.size() > 2) a->status = (COREWEBVIEW2_WEB_ERROR_STATUS)atoi(w[2].c_str()); web->onNavigationCompleted.raise(web, a); a->Release(); }
  else if (k == "title") { web->title = wide(un64(w[1])); web->onDocumentTitleChanged.raise(web, (IUnknown *)nullptr); }
  else if (k == "newwindow") { auto a = new ICoreWebView2NewWindowRequestedEventArgs_; a->uri = wide(un64(w[1])); web->onNewWindowRequested.raise(web, a); put(S("newwindow ") + (a->handled ? "1" : "0")); a->Release(); }
  else if (k == "permission") { auto a = new ICoreWebView2PermissionRequestedEventArgs_; web->onPermissionRequested.raise(web, a); put("permission " + std::to_string(a->state)); a->Release(); }
  else if (k == "failed") { auto a = new ICoreWebView2ProcessFailedEventArgs2_; a->kind = (COREWEBVIEW2_PROCESS_FAILED_KIND)atoi(w[1].c_str()); if (!a->kind) web->closed = true; web->onProcessFailed.raise(web, a); a->Release(); }
  else if (k == "key") { auto a = new ICoreWebView2AcceleratorKeyPressedEventArgs_; a->key = atoi(w[1].c_str()); if (w.size() > 2) a->kind = (COREWEBVIEW2_KEY_EVENT_KIND)atoi(w[2].c_str()); if (w.size() > 3) a->held = TRUE; ctl->onAcceleratorKeyPressed.raise(ctl, a); put(S("key ") + (a->handled ? "1" : "0")); a->Release(); }
  else if (k == "frame") {
    if (FILE *f = _wfopen(wide(un64(w[1])).c_str(), L"rb")) { frameW = atoi(w[2].c_str()); frameH = atoi(w[3].c_str()); frame.assign(frameW * frameH * 4, 0); if (fread(frame.data(), 1, frame.size(), f) != frame.size()) frameW = 0; fclose(f); InvalidateRect(child, nullptr, FALSE); UpdateWindow(child); }
    put("framed");
  }
}
static LRESULT CALLBACK earsProc(HWND w, UINT m, WPARAM a, LPARAM b) {
  HRESULT hr = S_OK;
  if (inside && (m == PROBE || (m >= LINE && m <= SCRIPT))) put("todo a-message-loop-inside-an-event");
  if (m == LINE) {
    S *s = (S *)b;
    if (*s == "exited") { if (env && !env->onBrowserProcessExited.all.empty()) { put("heard-the-end"); auto e = hold(env); auto x = new ICoreWebView2BrowserProcessExitedEventArgs_; e->onBrowserProcessExited.raise(e, x); x->Release(); e->Release(); } }
    else if (web && !web->closed) got(*s);
    delete s; return 0;
  }
  if (m == SCRIPT) { auto v = (ICoreWebView2_4_ *)b; if (auto h = v->scriptDone) { v->scriptDone = nullptr; if (!v->closed) { Inside in; h->Invoke(S_OK, L"1"); } h->Release(); } v->Release(); return 0; }
  if (m == ENV) { Inside in; auto h = envDone; envDone = nullptr; if (fails("environment", hr)) h->Invoke(hr, nullptr); else { env = new ICoreWebView2Environment5_; auto e = env; h->Invoke(S_OK, e); e->Release(); } if (twice()) h->Invoke(S_OK, nullptr); h->Release(); return 0; }
  if (m == WM_TIMER && a == CTL) {
    KillTimer(w, CTL);
    if (!ctlDone) return 0;
    Inside in;
    auto h = ctlDone; ctlDone = nullptr; DestroyWindow(unborn);
    if (fails("controller", hr)) h->Invoke(hr, nullptr);
    else {
      web = new ICoreWebView2_4_; ctl = new ICoreWebView2Controller4_; ctl->parent = ctlParent;
      child = CreateWindowExW(0, L"StandInEngine", L"", WS_CHILD | WS_VISIBLE, 0, 0, 10, 10, ctlParent, nullptr, GetModuleHandleW(nullptr), nullptr);
      put("controller"); h->Invoke(S_OK, ctl); ctl->Release();
    }
    if (twice()) h->Invoke(E_FAIL, nullptr);
    h->Release(); return 0;
  }
  return DefWindowProcW(w, m, a, b);
}
static DWORD WINAPI listen(void *) {
  S rest; std::vector<char> t(1 << 16);
  for (;;) {
    int n = recv(line, t.data(), (int)t.size(), 0);
    if (n <= 0) return 0;
    rest.append(t.data(), n);
    for (size_t i; (i = rest.find('\n')) != S::npos; rest.erase(0, i + 1)) PostMessageW(ears, LINE, 0, (LPARAM) new S(rest.substr(0, i)));
  }
}

extern "C" __declspec(dllexport) HRESULT STDMETHODCALLTYPE CreateWebViewEnvironmentWithOptionsInternal(bool running, int runtime, PCWSTR folder, IUnknown *options, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *h) {
  char port[20] = ""; wchar_t more[1000] = L""; HRESULT hr;
  GetEnvironmentVariableA("ENGINE_PORT", port, 20); GetEnvironmentVariableW(L"WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", more, 1000);
  APTTYPE kind; APTTYPEQUALIFIER q; if (FAILED(hr = CoGetApartmentType(&kind, &q))) return hr; if (kind != APTTYPE_STA && kind != APTTYPE_MAINSTA) return RPC_E_CHANGED_MODE;   // as described
  if (line == INVALID_SOCKET) {
    owner = GetCurrentThreadId(); WSADATA d; WSAStartup(MAKEWORD(2, 2), &d); InitializeCriticalSection(&lock);
    line = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    sockaddr_in a = {}; a.sin_family = AF_INET; a.sin_port = htons((u_short)atoi(port)); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (connect(line, (sockaddr *)&a, sizeof a)) return HRESULT_FROM_WIN32(WSAGetLastError());
    int one = 1; setsockopt(line, IPPROTO_TCP, TCP_NODELAY, (char *)&one, sizeof one);
    WNDCLASSW c = {}; c.lpfnWndProc = earsProc; c.hInstance = GetModuleHandleW(nullptr); c.lpszClassName = L"StandInEars"; RegisterClassW(&c);
    c.lpfnWndProc = childProc; c.lpszClassName = L"StandInEngine"; RegisterClassW(&c);
    ears = CreateWindowExW(0, L"StandInEars", L"", 0, 0, 0, 0, 0, HWND_MESSAGE, nullptr, c.hInstance, nullptr);
    CloseHandle(CreateThread(nullptr, 0, listen, nullptr, 0, nullptr));
  }
  DWORD level = 0, how = 0; GetProcessShutdownParameters(&level, &how); put("order " + std::to_string(level) + " " + std::to_string(how));
  put(S("environment ") + (running ? "1 " : "0 ") + std::to_string(runtime) + " " + text(folder) + " " + (options ? "options" : "none") + " " + text(more));
  where = folder; if (fails("call", hr)) return hr;
  CreateDirectoryW((std::wstring(folder) + L"\\EBWebView").c_str(), nullptr);   // here the real one keeps what the pages store
  envDone = listener(h, IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler); PostMessageW(ears, ENV, 0, 0);
  return S_OK;
}
extern "C" __declspec(dllexport) HRESULT STDMETHODCALLTYPE DllCanUnloadNow() { return S_FALSE; }
