/* Verdant Studio for Windows: the finished page, dist/verdant-studio.html, in a window of its own. Developed by Gergely Motolai.
 *
 * The page lies inside the .exe. Microsoft Edge WebView2 shows it, the engine that comes with Windows 11 and is on nearly every Windows 10, so there is nothing to install. The program itself asks
 * nothing of the network. It writes only to %LOCALAPPDATA%\Verdant Studio (what the page keeps, a second copy of it, where the files were saved, the place of the window, a short log) and to the files that are
 * saved with it. Where the engine is missing or does not start, it opens the same page in the web browser and puts that copy into Downloads.
 *
 * scripts/build_exe.py builds it, windows/test/run.js tests it. The reasons behind it are in CLAUDE.md under "The Windows program". */
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <ole2.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <stdarg.h>
#include <stdio.h>
#include <initializer_list>
#include <map>
#include <string>
#include <utility>
#include "WebView2.h"

static const wchar_t NAME[] = L"Verdant Studio", CLASS[] = L"VerdantStudioWindow", HOME[] = L"https://verdant-studio.localhost/";
static const wchar_t FOLDER[] = L"Verdant Studio";   // in %LOCALAPPDATA%, with everybody's designs. Like the address it must never change, also when the program gets another name
static const wchar_t START[] = L"start", ARGUMENTS[] = L"WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", VERSION[] = VERSION_TEXT;   // the last one comes from scripts/build_exe.py
static const wchar_t WEBVIEW2[] = L"https://developer.microsoft.com/microsoft-edge/webview2/consumer/";   // where Microsoft gives it away
static const COLORREF DARK = RGB(0x1C, 0x1D, 0x1B), LIGHT = RGB(0xE6, 0xE7, 0xE1), MUTED = RGB(0xA9, 0xAC, 0xA2);   // --chrome, --text and --muted of the page
static const GUID SAVES = { 0x6f1d8a52, 0x3c0b, 0x4e57, { 0x9a, 0x64, 0x21, 0xd7, 0x5e, 0x0c, 0xb3, 0x18 } };   // under this Windows remembers the last folder, whatever the .exe is called
enum { ICON = 1, PAGE, SHELL, PARTS, STARTING };   // resources, see app.rc
enum { WM_READY = WM_APP + 1, WM_FAILED, WM_NEXT, WM_FOCUS, WM_FINISH, WM_STAY, WM_OVER };   // everything that shows a window or takes the engine down waits for the message loop: never from inside one of its events
enum { T_SLOW = 1, T_AGAIN, T_CLOSE, T_OVER, T_KEEP };   // windows/test/run.js moves the first one on
static const ULONG_PTR OPEN_FILE = 0x5644;   // WM_COPYDATA from a second start: the file to open, or nothing

/* ------------------------------------------------------------------ small things */
template <class T> class Ref {   // holds a COM object, lets go of it at the end
  T *p = nullptr;
 public:
  Ref() {}
  explicit Ref(T *q) : p(q) {}   // takes over the one reference that is there
  Ref(const Ref &) = delete;
  Ref &operator=(const Ref &) = delete;
  ~Ref() { reset(); }
  void reset() { T *q = p; p = nullptr; if (q) q->Release(); }
  void keep(T *q) { if (q) q->AddRef(); reset(); p = q; }
  T **out() { reset(); return &p; }
  T *operator->() const { return p; }
  operator T *() const { return p; }
};
struct Text {   // a string that COM hands out
  wchar_t *s = nullptr;
  Text() {}
  Text(const Text &) = delete;
  Text &operator=(const Text &) = delete;
  ~Text() { CoTaskMemFree(s); }
};
template <class T> static bool as(IUnknown *from, REFIID i, Ref<T> &to) { return from && SUCCEEDED(from->QueryInterface(i, (void **)to.out())); }   // a newer interface, if the engine is new enough
#define AS(FROM, I, TO) as<I>(FROM, IID_##I, TO)

/* a lambda as an event handler of the engine, which counts how often it holds it */
template <class I, class F, class... A> class Handler final : public I {
  LONG refs = 1;
  const IID &iid;
  F f;
 public:
  Handler(const IID &i, F g) : iid(i), f(g) {}
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID i, void **p) override {
    if (!p) return E_POINTER;
    if (!IsEqualIID(i, IID_IUnknown) && !IsEqualIID(i, iid)) { *p = nullptr; return E_NOINTERFACE; }
    AddRef(); *p = static_cast<I *>(this); return S_OK;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&refs); }
  ULONG STDMETHODCALLTYPE Release() override { LONG n = InterlockedDecrement(&refs); if (!n) delete this; return n; }
  HRESULT STDMETHODCALLTYPE Invoke(A... a) override { return f(a...); }
};
template <class I, class F, class... A> static I *handler(const IID &i, HRESULT (STDMETHODCALLTYPE I::*)(A...), F f) { return new Handler<I, F, A...>(i, f); }
#define ON(I, ...) Ref<I>(handler<I>(IID_##I, &I::Invoke, __VA_ARGS__))

struct Bytes { const BYTE *at; DWORD n; };
static Bytes resource(int id) {
  HRSRC r = FindResourceW(nullptr, MAKEINTRESOURCEW(id), RT_RCDATA);
  HGLOBAL g = r ? LoadResource(nullptr, r) : nullptr;
  return { g ? (const BYTE *)LockResource(g) : nullptr, r ? SizeofResource(nullptr, r) : 0 };
}
static std::wstring wide(const Bytes &b) {
  int n = MultiByteToWideChar(CP_UTF8, 0, (const char *)b.at, b.n, nullptr, 0);
  std::wstring s(n, L' ');
  if (n) MultiByteToWideChar(CP_UTF8, 0, (const char *)b.at, b.n, &s[0], n);
  return s;
}
static std::string utf8(const std::wstring &w) {
  int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
  std::string s(n, ' ');
  if (n) WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), &s[0], n, nullptr, nullptr);
  return s;
}
static std::wstring why(HRESULT hr) {   // what Windows says about an error, with its number
  wchar_t *t = nullptr, num[24];
  DWORD n = FormatMessageW(FORMAT_MESSAGE_ALLOCATE_BUFFER | FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS, nullptr, hr, 0, (wchar_t *)&t, 0, nullptr);
  while (n && (t[n - 1] == L'\n' || t[n - 1] == L'\r' || t[n - 1] == L' ')) n--;
  std::wstring s = n ? std::wstring(t, n) + L" " : L"";
  LocalFree(t);
  swprintf(num, 24, L"(0x%08lX)", (unsigned long)hr);
  return s + num;
}
static bool there(const std::wstring &path) { return GetFileAttributesW(path.c_str()) != INVALID_FILE_ATTRIBUTES; }
static std::wstring baseName(const std::wstring &path) { return PathFindFileNameW(path.c_str()); }
static std::wstring folderOf(const std::wstring &path) { return path.substr(0, path.size() - baseName(path).size()); }
static bool asAdministrator() {
  HANDLE t; TOKEN_ELEVATION_TYPE k = TokenElevationTypeDefault; DWORD n;
  if (!OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &t)) return false;
  GetTokenInformation(t, TokenElevationType, &k, sizeof k, &n);
  CloseHandle(t);
  return k == TokenElevationTypeFull;
}
template <class F> static F fromWindows(const wchar_t *dll, const char *name) {   // functions of libraries that Windows would otherwise look for beside the .exe first, where a download can have put anything
  HMODULE m = LoadLibraryExW(dll, nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
  return m ? (F)(void *)GetProcAddress(m, name) : nullptr;
}

/* ------------------------------------------------------------------ what there is */
static HWND win, asking;                           // the window; the question that is on the screen now
static Ref<ICoreWebView2Environment> env;
static Ref<ICoreWebView2Controller> ctl;
static Ref<ICoreWebView2> web;
static std::wstring store, version;                // %LOCALAPPDATA%\Verdant Studio; which engine it is
static bool fresh;                                 // that folder was not there before: the first start here
static std::wstring toOpen;                        // a design file from the command line, a drop on the .exe or a second start; several with a | between
static std::map<int, std::string> given; static int givenNo;   // its bytes, handed to the page under /open/<number>, once
static std::map<int, std::wstring> origins;        // where these lie: the page says “opened <number>” when one is on the screen
struct File { std::wstring name, design; std::string bytes; unsigned long long size = 0; bool copy = false, bad = false, whole = false; };   // design: the number of the design that it was made from
static File coming, toSave, toKeep;                // the one that comes from the page piece by piece; the one that waits for the Save window; the copy of all designs
static std::map<std::wstring, std::wstring> chosen;   // a design and the name the page offers for it -> the file it was saved to the last time; a design without a name -> the file it was opened from after that
static bool ready, ran, shown, watched;            // the page is there; it was there at least once; the engine draws (not minimized); it says when its processes have ended
static bool forgetful, wipes, roams;               // the computer may throw the user's files away at the end of the day; it does so for certain; but not what is in Documents
static DWORD locked;                               // why the program cannot write into its folder; 0 when it can
static bool ending, safe;                          // Windows is shutting down. Its engine may go at any moment, and that is no reason to begin anew; the page has written everything
static bool closing, wantClose;                    // the window is about to close; it closes as soon as the file is written
static ULONGLONG pressed;                          // when X was pressed for that
static bool unkept, brief;                         // the last copy of the designs found no room on the disk; the page had none for the plan that is on the screen
static bool afloat;                                // the page crashed while there was no room: what it takes for safe since then may be in the engine's memory only
static std::wstring loose;                         // the names of the designs that would be lost with the end of the program, and are in no file yet
static volatile LONG landing;                      // the file from the Save window: 1 on its way to the drive, 2 it is there, 3 and the page knows it. See WM_QUERYENDSESSION
static int busy;                                   // a Save window or a question is open, or a file is being written. What comes meanwhile waits for its turn, see next()
static HRESULT trouble = S_OK;                     // the start has failed or a part of the engine has gone
static bool slow, patience;                        // the start takes long; the question that is open is whether to go on waiting for it, and it goes away by itself
static int life;                                   // goes up when the engine is taken down: news of an earlier one does not count any more
static int tries; static ULONGLONG since;          // how often this start has failed, and when it began
static ULONGLONG crashes[3];                       // when the engine went while the page was there
static WINDOWPLACEMENT before = { sizeof before, 0, 0, {}, {}, {} };   // where the window was before F11

/* A line in log.txt, so that something can be found out from a distance when it does not work on some computer. No names, no designs. 0, or why it could not be written */
static DWORD note(const wchar_t *f, ...) {
  wchar_t t[500]; SYSTEMTIME s; va_list a; DWORD k = 0; LARGE_INTEGER size = {};
  if (store.empty()) return ERROR_PATH_NOT_FOUND;
  GetLocalTime(&s);
  int n = swprintf(t, 40, L"%04d-%02d-%02d %02d:%02d:%02d  ", s.wYear, s.wMonth, s.wDay, s.wHour, s.wMinute, s.wSecond);
  va_start(a, f); int m = vswprintf(t + n, 440, f, a); va_end(a);
  std::string line = utf8(std::wstring(t, n + (m > 0 ? m : 0)) + L"\r\n");
  HANDLE h = CreateFileW((store + L"\\log.txt").c_str(), FILE_APPEND_DATA | FILE_WRITE_DATA, FILE_SHARE_READ, nullptr, OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (h == INVALID_HANDLE_VALUE) return GetLastError();
  if (GetFileSizeEx(h, &size) && size.QuadPart > 50000) SetEndOfFile(h); else SetFilePointer(h, 0, nullptr, FILE_END);   // it does not grow for ever
  DWORD e = WriteFile(h, line.data(), (DWORD)line.size(), &k, nullptr) ? 0 : GetLastError();
  CloseHandle(h);
  return e;
}

/* ------------------------------------------------------------------ questions */
static HRESULT CALLBACK asked(HWND w, UINT m, WPARAM, LPARAM, LONG_PTR) {
  if (m == TDN_CREATED) asking = w;
  if (m == TDN_DESTROYED) asking = nullptr;
  return S_OK;
}
/* a message with buttons; which one was pressed (1, 2, 3), 0 for none */
static int ask(const wchar_t *title, const std::wstring &text, std::initializer_list<const wchar_t *> buttons, bool error = false) {
  TASKDIALOG_BUTTON b[3];
  TASKDIALOGCONFIG c = {};
  int hit = 0;
  for (const wchar_t *t : buttons) { b[c.cButtons] = { (int)c.cButtons + 101, t }; c.cButtons++; }   // above the numbers of OK, Cancel and the like
  c.cbSize = sizeof c; c.hwndParent = win && IsWindowVisible(win) ? win : nullptr; c.hInstance = GetModuleHandleW(nullptr);
  c.dwFlags = TDF_ALLOW_DIALOG_CANCELLATION | TDF_SIZE_TO_CONTENT | (IsIconic(win) ? 0 : TDF_POSITION_RELATIVE_TO_WINDOW);   // relative to a minimized window would be in the corner of the screen
  c.pszWindowTitle = NAME; c.pszMainInstruction = title; c.pszContent = text.c_str();
  c.pszMainIcon = error ? TD_WARNING_ICON : TD_INFORMATION_ICON;
  c.pButtons = b; c.nDefaultButton = 101; c.pfCallback = asked;
  busy++;
  if (FAILED(TaskDialogIndirect(&c, &hit, nullptr, nullptr))) MessageBoxW(c.hwndParent, (std::wstring(title) + L"\n\n" + text).c_str(), NAME, MB_OK | MB_ICONWARNING);
  busy--;
  return hit > 100 ? hit - 100 : 0;
}
static void tell(const std::wstring &text) { if (web) web->PostWebMessageAsString(text.c_str()); }   // to shell.js

/* ------------------------------------------------------------------ files */
/* goes on with the messages of the window until the handle is set, or the answer is there, or the window is gone, or the time is over */
static void wait(HANDLE h, DWORD ms, const bool &answered = false) {
  for (ULONGLONG end = GetTickCount64() + ms, now; IsWindow(win) && !answered && (now = GetTickCount64()) < end;) {
    if (MsgWaitForMultipleObjectsEx(h ? 1 : 0, &h, (DWORD)(end - now), QS_ALLINPUT, MWMO_INPUTAVAILABLE) == WAIT_OBJECT_0 && h) return;
    for (MSG m; PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE);) {
      if (m.message == WM_QUIT) { PostQuitMessage((int)m.wParam); return; }
      TranslateMessage(&m); DispatchMessageW(&m);
    }
  }
}
/* A slow USB drive or a network folder can take many seconds. The work goes into a thread of its own, or Windows would write “Not responding” over the window and people would end the program in the middle */
template <class F> static DWORD aside(F work, const wchar_t *hint) {
  struct Job { F &work; DWORD e; } job = { work, 0 };
  HANDLE h = CreateThread(nullptr, 0, [](void *p) -> DWORD { ((Job *)p)->e = ((Job *)p)->work(); return 0; }, &job, 0, nullptr);
  if (!h) return work();
  busy++;
  wait(h, 700);
  while (WaitForSingleObject(h, 0) == WAIT_TIMEOUT && IsWindow(win)) { if (*hint) tell(wantClose ? L"hint It closes as soon as this is done" : hint); wait(h, 2000); }   // again and again: shell.js takes the line away a little later
  WaitForSingleObject(h, INFINITE);
  busy--;
  CloseHandle(h);
  return job.e;
}
static bool full(DWORD e) { return e == ERROR_DISK_FULL || e == ERROR_HANDLE_DISK_FULL || e == ERROR_DISK_QUOTA_EXCEEDED; }
static void drop(const std::wstring &path) { for (int i = 0; i < 6 && !DeleteFileW(path.c_str()) && GetLastError() != ERROR_FILE_NOT_FOUND; i++) Sleep(100); }   // a virus scanner can hold it for a moment
static DWORD put(const std::wstring &path, DWORD how, const void *at, size_t n, bool &begun) {   // 0 only when all of it has reached the drive; begun: the file could be opened
  HANDLE h = CreateFileW(path.c_str(), GENERIC_WRITE, FILE_SHARE_READ, nullptr, how, FILE_ATTRIBUTE_NORMAL, nullptr);
  begun = h != INVALID_HANDLE_VALUE;
  if (!begun) return GetLastError();
  DWORD e = 0;
  for (size_t i = 0; i < n && !e;) {
    DWORD k = 0, want = (DWORD)(n - i < (1u << 20) ? n - i : (1u << 20));
    if (!WriteFile(h, (const BYTE *)at + i, want, &k, nullptr)) e = GetLastError(); else if (!k) e = ERROR_DISK_FULL;
    i += k;
  }
  if (!e && !SetEndOfFile(h)) e = GetLastError();
  if (!e && !FlushFileBuffers(h) && GetLastError() != ERROR_INVALID_FUNCTION && GetLastError() != ERROR_NOT_SUPPORTED) e = GetLastError();   // some network drives cannot
  if (!CloseHandle(h) && !e) e = GetLastError();
  if (e && how == CREATE_NEW) drop(path);
  return e;
}
static bool readWhole(const std::wstring &path, std::string &out, DWORD &e, LONGLONG most = 50000000) {   // the page takes files up to 40 MB and says so itself
  HANDLE h = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
  LARGE_INTEGER n = {};
  e = 0; out.clear();
  if (h == INVALID_HANDLE_VALUE) { e = GetLastError(); return false; }
  if (!GetFileSizeEx(h, &n)) e = GetLastError(); else if (n.QuadPart > most) e = ERROR_FILE_TOO_LARGE;
  if (!e) {
    out.resize((size_t)n.QuadPart);
    for (size_t i = 0; i < out.size() && !e;) {
      DWORD k = 0;
      if (!ReadFile(h, &out[i], (DWORD)(out.size() - i), &k, nullptr)) e = GetLastError(); else if (!k) { out.resize(i); break; }
      i += k;
    }
  }
  CloseHandle(h);
  return !e;
}

/* Writes all of it or nothing. The bytes go into a second file, then the two change places: a full disk, a pulled USB drive or a program that has the file open does not cost the file that was there.
 * 0 or the error */
static DWORD writeWhole(const std::wstring &path, const void *at, size_t n) {
  std::wstring part = path + L"~" + std::to_wstring(GetTickCount64() % 1000000), old = part + L"-old.tmp";
  part += L".tmp";   // OneDrive leaves these alone
  bool begun = false, lost = false;
  DWORD e = put(part, CREATE_NEW, at, n, begun);
  if (e && begun) return e;   // the drive is full, or its connection has gone. The same would happen to the file that is there
  for (int i = 0; !e && i < 8; i++) {   // OneDrive, a virus scanner or a viewer has the old file for a moment: again a little later
    if (i) Sleep(120);
    if (there(path) ? ReplaceFileW(path.c_str(), part.c_str(), old.c_str(), REPLACEFILE_IGNORE_MERGE_ERRORS, nullptr, nullptr) || MoveFileExW(part.c_str(), path.c_str(), MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)
                    : MoveFileExW(part.c_str(), path.c_str(), MOVEFILE_WRITE_THROUGH)) {
      if (there(old)) drop(old);
      return 0;
    }
  }
  if (!there(path) && there(old)) MoveFileExW(old.c_str(), path.c_str(), 0);
  /* no second file is allowed here, or they may not change places: into the file itself, and what was in it goes back if that fails */
  std::string was; DWORD unread = 0;
  bool had = there(path);
  if (had && !readWhole(path, was, unread, 1000000000)) e = unread;
  else {
    e = put(path, had ? OPEN_EXISTING : CREATE_NEW, at, n, begun);
    if (e && had && begun) lost = put(path, OPEN_EXISTING, was.data(), was.size(), begun);
  }
  if (!lost && there(part)) drop(part);   // otherwise it is the only one that is whole
  return e;
}
static bool unbase64(const wchar_t *s, std::string &out) {
  unsigned v = 0; int bits = 0;
  for (; *s && *s != L'='; s++) {
    wchar_t c = *s;
    int d = c >= L'A' && c <= L'Z' ? c - L'A' : c >= L'a' && c <= L'z' ? c - L'a' + 26 : c >= L'0' && c <= L'9' ? c - L'0' + 52 : c == L'+' ? 62 : c == L'/' ? 63 : -1;
    if (d < 0) return false;
    v = v << 6 | d; bits += 6;
    if (bits >= 8) { bits -= 8; out.push_back((char)(v >> bits & 255)); }
  }
  return true;
}

/* why a file could not be written, in words that help: Windows' own are hard to understand for most of these. barred: the program may not write into this folder */
static std::wstring reason(DWORD e, const std::wstring &path, bool &barred) {
  std::wstring number = L" (Windows error " + std::to_wstring(e) + L")";
  barred = (e == ERROR_ACCESS_DENIED || e == ERROR_FILE_NOT_FOUND || e == ERROR_PATH_NOT_FOUND) && there(folderOf(path));
  if (barred) return L"Windows did not let the program write into this folder. Its ransomware protection (“controlled folder access”) can be the reason: it keeps programs it does not know out of folders such as Documents and Pictures." + number;
  if (full(e)) return L"There is not enough room for it." + number;
  switch (e) {
    case ERROR_SHARING_VIOLATION: case ERROR_LOCK_VIOLATION: case ERROR_USER_MAPPED_FILE: return L"Another program has “" + baseName(path) + L"” open, for example Acrobat or Excel. Close it there, or choose another name." + number;
    case ERROR_WRITE_PROTECT: return L"The drive is write-protected." + number;
    case ERROR_INVALID_NAME: case ERROR_FILENAME_EXCED_RANGE: return L"Windows does not take this name. Try a shorter one." + number;
    case ERROR_PATH_NOT_FOUND: case ERROR_FILE_NOT_FOUND: case ERROR_INVALID_DRIVE: case ERROR_NOT_READY: case ERROR_BAD_NETPATH: case ERROR_DEV_NOT_EXIST: case ERROR_NETNAME_DELETED: case ERROR_BAD_NET_NAME:
    case ERROR_NO_SUCH_DEVICE: case ERROR_UNRECOGNIZED_VOLUME: case ERROR_FILE_INVALID: case ERROR_IO_DEVICE: case ERROR_DEVICE_NOT_CONNECTED: case ERROR_REM_NOT_LIST: case ERROR_UNEXP_NET_ERR:
    case ERROR_SEM_TIMEOUT: case ERROR_NO_MEDIA_IN_DRIVE: case ERROR_NETWORK_UNREACHABLE: case ERROR_DEVICE_REMOVED: return L"The drive or the network folder cannot be reached any more." + number;
  }
  return why(HRESULT_FROM_WIN32(e));
}

static void again(HRESULT hr);
static void leave();
static void openFile();
static void saveFile();
static void next() {   // what has been waiting for its turn, one thing at a time
  if (busy || closing) return;
  if (FAILED(trouble)) {
    if (ending) return;   // if the shutdown is called off, WM_ENDSESSION comes back here
    HRESULT hr = trouble; trouble = S_OK; again(hr); return;
  }
  if (!IsWindowEnabled(win)) return;   // the page's own Open window is there. It goes on when that is closed (WM_ENABLE)
  if (toSave.whole) saveFile();
  else if (wantClose) { wantClose = false; PostMessageW(win, WM_CLOSE, 0, 0); }
  else openFile();
}

/* All that the page keeps lies in a database of the engine. After a power cut such a database can come back empty or old, without a word, and the designs of a whole course would be gone. So the page sends a
 * copy of everything now and then, and shell.js puts it back when the engine knows less than the copy */
static std::wstring copyFile() { return store + L"\\designs.json"; }
static void keepCopy() {
  File f = std::move(toKeep);
  toKeep = File();
  DWORD e = f.bad || store.empty() ? ERROR_INVALID_DATA : aside([&] { return writeWhole(copyFile(), f.bytes.data(), f.bytes.size()); }, L"");
  if (e) note(L"the copy of the designs was not written: error %lu", e);
  unkept = full(e);   // then the engine cannot keep them either, see stays()
  tell(!e ? L"kept" : unkept ? L"failed full" : L"failed");
}

/* the number of the design in a design file; nothing in a file of another kind. Two designs can have the same project name, and then the page offers the same file name for both */
static std::string designIn(const std::string &t) {
  if (t.empty() || t[0] != '{') return "";
  size_t a = t.find("\"pid\""), b = a == std::string::npos ? a : t.find('"', a + 5), c = b == std::string::npos ? b : t.find('"', b + 1);
  return c == std::string::npos ? "" : t.substr(b + 1, c - b - 1);
}
/* The marks of the saves that the design in a file goes back to, the one of this file last. The page puts them there (`saves` in src/app.js). A file from before 1.0.2 has none: its bytes give one, and the page
 * notes the same when it opens such a file (`fileMark`) */
static std::string savesIn(const std::string &t) {
  size_t a = t.find("\"saves\":"), b = a == std::string::npos ? a : t.find('"', a + 8), c = b == std::string::npos ? b : t.find('"', b + 1);
  if (c != std::string::npos) return t.substr(b + 1, c - b - 1);
  unsigned x = 2166136261u, y = 5381; char mark[20];
  for (unsigned char q : t) { x = (x ^ q) * 16777619u; y = y * 33 ^ q; }
  snprintf(mark, sizeof mark, "%08x%08x", x, y);
  return mark;
}
/* What would be lost when `now` takes the place of `was`? 0: nothing, that one is a version from before, and this plan was drawn on from it. 1: something in this design that the plan does not have. It was drawn
 * on at another computer and not opened here, or the plan is an older one itself, because there was no room for the last one in the page. The plan can also come from the time before 1.0.2 and have no marks: then
 * nobody can tell. 2: another design */
static int lost(const std::string &was, const std::string &now) {
  auto number = [](const std::string &t) { std::string d = designIn(t); while (!d.empty() && d.back() == '_') d.pop_back(); return d; };   // with a “_”: the page had no room for two versions of it (keepOther in src/app.js)
  std::string mine = " " + savesIn(now) + " ", its = savesIn(was), id = number(now), there = number(was);
  if (id.empty() || there.empty() || was == now) return 0;
  bool same = there == id;
  for (size_t a = 0, b; a < its.size(); a = b + 1) {
    b = its.find(' ', a); if (b == std::string::npos) b = its.size();
    if (mine.find(" " + its.substr(a, b - a) + " ") == std::string::npos) continue;
    if (b == its.size()) return 0;   // its own save, so everything in it
    same = true;   // both go back to this one
  }
  return same ? 1 : 2;
}
/* on a computer that throws the user's files away (wipes): Documents, the desktop and Downloads go too, where they are in the user's folder and not on the network. What OneDrive has there is on the web as well */
static bool doomed(const std::wstring &path) {
  wchar_t *home = nullptr, cloud[MAX_PATH] = L"";
  auto in = [&](const wchar_t *dir) { int n = lstrlenW(dir); return n && (int)path.size() > n && path[n] == L'\\' && CompareStringOrdinal(path.c_str(), n, dir, n, TRUE) == CSTR_EQUAL; };
  if (wipes && !roams) { SHGetKnownFolderPath(FOLDERID_Profile, KF_FLAG_DEFAULT, nullptr, &home); GetEnvironmentVariableW(L"OneDrive", cloud, MAX_PATH); }
  bool yes = home && in(home) && !in(cloud);
  CoTaskMemFree(home);
  return yes;
}
/* chosen, for the next day: a line for each, the design and the name from the page, a tab, the file. Without it Save would offer another name in the folder of another client, and the file that was sent would stay the old one */
static std::wstring chosenFile() { return store + L"\\files.txt"; }
static void readChosen() {
  std::string t; DWORD e; size_t a = 0, b, c;
  if (store.empty() || !readWhole(chosenFile(), t, e)) return;
  for (std::wstring w = wide({ (const BYTE *)t.data(), (DWORD)t.size() }); (b = w.find(L'\t', a)) != std::wstring::npos && (c = w.find(L'\n', b)) != std::wstring::npos; a = c + 1) chosen[w.substr(a, b - a)] = w.substr(b + 1, c - b - 1);
}
static void keepChosen() {
  std::wstring w; for (auto &c : chosen) w += c.first + L"\t" + c.second + L"\n";
  std::string t = utf8(w); if (!store.empty()) writeWhole(chosenFile(), t.data(), t.size());
}
/* a design was opened from this file: Save goes on in it. Out of a zip file or an e-mail Windows opens only a copy, in a hidden folder (AppData\Local, where the program has its own): then just the name */
static void cameFrom(const std::string &id, std::wstring path) {
  if (id.empty() || id.find_first_of("\t\r\n") != std::string::npos) return;
  wchar_t whole[1024]; DWORD n = path.find(L'~') == std::wstring::npos ? 0 : GetLongPathNameW(path.c_str(), whole, 1024);
  std::wstring hidden = folderOf(store), &file = chosen[std::wstring(id.begin(), id.end()) + L"/"];
  if (n && n < 1024) path = whole;   // C:\Users\ADMINI~1\…
  if (!hidden.empty() && !StrCmpNIW(path.c_str(), hidden.c_str(), (int)hidden.size())) path = baseName(path);
  if (lstrcmpiW(PathFindExtensionW(path.c_str()), L".json")) path.clear();   // a design that somebody has as plan.txt: Save begins anew
  if (file != path) { file = path; keepChosen(); }
}
/* the Save window for the file that has come from the page. The page waits for the answer: saved, declined, or failed when there is no way to save it */
static void saveFile() {
  static bool told;                                  // that such a folder is thrown away
  File f = std::move(toSave);
  toSave = File();
  if (f.bad) { note(L"a file did not arrive whole"); tell(L"failed"); next(); return; }
  static const wchar_t *KINDS[][2] = { { L"json", L"Verdant Studio design" }, { L"pdf", L"PDF document" }, { L"png", L"Picture" }, { L"csv", L"Table for a spreadsheet" } };
  std::wstring ending = PathFindExtensionW(f.name.c_str()), label = L"File", pattern = L"*" + ending;
  std::wstring of = f.design + L"/" + f.name, from = lstrcmpiW(ending.c_str(), L".json") ? of : f.design + L"/", last = chosen.count(from) ? chosen[from] : chosen.count(of) ? chosen[of] : L"", name = last.empty() ? f.name : baseName(last), folder = folderOf(last);   // where this design was opened or saved the last time, or Save would leave the old file as it is and make a second one
  for (auto &k : KINDS) if (!lstrcmpiW((L"." + std::wstring(k[0])).c_str(), ending.c_str())) label = k[1];
  if (ending.empty()) pattern = L"*.*"; else label += L" (" + pattern + L")";
  const wchar_t *answer = L"declined"; bool barred = false;
  busy++;
  if (!folder.empty() && aside([&] { return there(folder) ? 0ul : ERROR_PATH_NOT_FOUND; }, L"hint Looking for the folder from last time\x2026")) folder.clear();   // the USB drive has been pulled out, or the network is another one today
  while (!closing) {
    Ref<IFileSaveDialog> d; Ref<IShellItem> item, at; Text t;
    HRESULT hr = CoCreateInstance(CLSID_FileSaveDialog, nullptr, CLSCTX_INPROC_SERVER, IID_IFileSaveDialog, (void **)d.out());
    if (SUCCEEDED(hr)) {
      COMDLG_FILTERSPEC type = { label.c_str(), pattern.c_str() };
      FILEOPENDIALOGOPTIONS o = 0;
      d->SetClientGuid(SAVES);
      d->GetOptions(&o);
      d->SetOptions(o | FOS_OVERWRITEPROMPT | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_NOREADONLYRETURN | FOS_STRICTFILETYPES | FOS_NOTESTFILECREATE);   // the last one: the program tries it itself and can say why not
      d->SetFileTypes(1, &type); d->SetFileName(name.c_str());
      if (!ending.empty()) d->SetDefaultExtension(ending.c_str() + 1);
      if (barred) SHGetKnownFolderItem(FOLDERID_Downloads, KF_FLAG_DEFAULT, nullptr, IID_IShellItem, (void **)at.out()); else if (!folder.empty()) SHCreateItemFromParsingName(folder.c_str(), nullptr, IID_IShellItem, (void **)at.out());
      if (at) d->SetFolder(at);   // otherwise where Windows was the last time
      folder.clear();
      hr = d->Show(win);
      if (hr == HRESULT_FROM_WIN32(ERROR_CANCELLED)) break;
    }
    if (SUCCEEDED(hr)) hr = d->GetResult(item.out());
    if (SUCCEEDED(hr)) hr = item->GetDisplayName(SIGDN_FILESYSPATH, &t.s);
    if (FAILED(hr)) { note(L"the Save window failed: 0x%08lX", hr); answer = L"failed"; break; }   // then the page shows its own way out
    std::wstring path = t.s;
    if (!told && doomed(path)) {
      if (ask(L"Save it in another place?", L"This computer throws away everything in this folder when you sign out. Choose another place, for example a USB drive.", { L"Choose another place", L"Save it here" }, true) != 2) { name = baseName(path); continue; }
      told = true;
    }
    if (!ending.empty() && lstrcmpiW(PathFindExtensionW(path.c_str()), ending.c_str())) {   // a design called plan.png would not be found again
      path += ending;
      if (there(path) && ask(L"Replace the file that is there?", L"“" + baseName(path) + L"” already exists.", { L"Choose another name", L"Replace it" }, true) != 2) { name = baseName(path); folder = folderOf(path); continue; }
    }
    name = baseName(path);
    /* Windows asks before it replaces a file, but it does so at every saving, and people get used to Yes. That must not cost another design, or what was drawn on this one at another computer */
    std::string was; int over = 0; DWORD blind = 0;
    auto write = [&] { DWORD e = writeWhole(path, f.bytes.data(), f.bytes.size()); landing = e ? 0 : 2; return e; };
    landing = 1;
    DWORD e = aside([&] {   // looked at and written in one go: the end of Windows waits for both
      if (!designIn(f.bytes).empty()) {
        for (int i = 0; !readWhole(path, was, blind) && (blind == ERROR_SHARING_VIOLATION || blind == ERROR_LOCK_VIOLATION); i++) {   // another program has it for itself, perhaps only for a moment: OneDrive, which is just putting a newer one there. What nobody could look at is not replaced
          if (i == 8) { landing = 0; return blind; }
          Sleep(120);
        }
        if (!blind) over = lost(was, f.bytes);
        else if (blind != ERROR_FILE_TOO_LARGE && there(path)) over = 3;   // a file of OneDrive that is only on the web, for example, and no network
      }
      if (over) { landing = 0; return 0ul; }
      return write();
    }, L"hint Saving\x2026");
    if (over && ask(over == 2 ? L"Replace another design?" : over == 3 ? L"This file cannot be read now" : L"This file may be newer than your plan", L"“" + name + (over == 2 ? L"” holds another design, not an older version of this one."
        : over == 3 ? L"” is there, but Windows could not read it, so nobody can tell whether your plan has everything that is in it. " + why(HRESULT_FROM_WIN32(blind)) + L"\n\nIf you replace it, what is in it is gone. With another name you keep both."
        : L"” may have something in it that your plan does not have. Perhaps it was drawn on at another computer. If you replace it, that work is gone. With another name you keep both."), { L"Choose another name", L"Replace it" }, true) != 2) {
      std::wstring stem = path.substr(0, path.size() - ending.size()) + L" ("; int i = 2;
      while (i < 100 && there(stem + std::to_wstring(i) + L")" + ending)) i++;
      name = baseName(stem) + std::to_wstring(i) + L")" + ending; folder = folderOf(path); continue;   // “My yard (2).json” stands in the window then
    }
    if (over) { landing = 1; e = aside(write, L"hint Saving\x2026"); }
    if (!e) { chosen.erase(from); chosen[of] = path; keepChosen(); answer = L"saved"; break; }
    note(L"a file was not saved: error %lu", e);
    bool open = e == ERROR_SHARING_VIOLATION || e == ERROR_LOCK_VIOLATION || e == ERROR_USER_MAPPED_FILE;   // reason() has said what to do
    if (closing || ask(L"The file was not saved", reason(e, path, barred) + L"\n\nYour plan is still in the program." + (open ? L"" : full(e) ? L" Make room, or choose another drive, for example a USB drive." : L" Choose another place, for example Downloads or a USB drive."),
        { open ? L"Save again" : L"Choose another place", L"Cancel" }, true) != 1) break;
    if (open) folder = folderOf(path);
  }
  busy--;
  if (landing != 3) tell(answer);
  landing = 0;
  PostMessageW(win, WM_FOCUS, 0, 0);
  next();
}

/* the page is there and a design file waits: read it and let the page fetch it */
static void openFile() {
  if (toOpen.empty() || !ready) return;
  std::wstring path = toOpen.substr(0, toOpen.find(L'|')); std::string bytes; DWORD e = 0;
  toOpen.erase(0, path.size() + 1);
  aside([&] { readWhole(path, bytes, e); return e; }, L"hint Opening\x2026");
  if (closing) return;
  if (e) { ask(L"The file could not be opened", L"“" + baseName(path) + L"”\n\n" + (e == ERROR_FILE_TOO_LARGE ? L"It is too big to be a design." : why(HRESULT_FROM_WIN32(e))), { L"Close" }, true); PostMessageW(win, WM_FOCUS, 0, 0); next(); return; }
  if (FAILED(trouble)) { toOpen = toOpen.empty() ? path : path + L"|" + toOpen; next(); return; }   // the page has gone meanwhile: when it is there again
  origins[++givenNo] = path;
  given[givenNo].swap(bytes);
  tell(L"open " + std::to_wstring(givenNo) + L" " + baseName(path));
  next();
}

/* ------------------------------------------------------------------ without the engine: the same page in the web browser */
static bool intact() {   // the copy of the designs can be read. The page writes it in one piece, with {"kept":{...}} at the end
  std::string t; DWORD e;
  return readWhole(copyFile(), t, e, 200000000) && t.size() > 2 && !t.compare(t.size() - 2, 2, "}}") && t.find('\0') == std::string::npos;
}
/* The browser cannot see what this window keeps, and nobody can hand it a file. So all designs go to Downloads as one file, and Open in the page takes that (openAll in src/app.js). These are the words for it */
static std::wstring along() {
  std::wstring t;
  if (!store.empty() && intact()) t = L"\n\nThe browser does not show the designs of this window by itself. If you open it now, there will be a file with all of them in Downloads, “Verdant Studio designs.json”: when the page is there, press Open at the top of it and choose that file.";
  if (!toOpen.empty()) t += L"\n\nTo see “" + baseName(toOpen.substr(0, toOpen.find(L'|'))) + L"” there, press Open at the top of the page and choose it.";
  return t;
}
static void inBrowser() {
  wchar_t *d = nullptr;
  if (!store.empty() && there(copyFile()) && (FAILED(SHGetKnownFolderPath(FOLDERID_Downloads, KF_FLAG_CREATE, nullptr, &d)) || !CopyFileW(copyFile().c_str(), (std::wstring(d) + L"\\Verdant Studio designs.json").c_str(), FALSE)))
    ask(L"Your designs could not be copied to Downloads", L"They are in this file. When the page is there, press Open at the top of it and choose this file:\n" + copyFile(), { L"Go on" }, true);
  CoTaskMemFree(d);
  Bytes page = resource(PAGE);
  wchar_t tmp[MAX_PATH + 2] = L"";
  std::wstring path = store + L"\\verdant-studio.html";
  if (store.empty() || writeWhole(path, page.at, page.n)) {
    GetTempPathW(MAX_PATH + 1, tmp); path = std::wstring(tmp) + L"verdant-studio.html";
    if (DWORD e = writeWhole(path, page.at, page.n)) { ask(L"Verdant Studio could not start", why(HRESULT_FROM_WIN32(e)), { L"Close" }, true); return; }
  }
  SHELLEXECUTEINFOW x = {};
  x.cbSize = sizeof x; x.fMask = SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI; x.lpFile = path.c_str(); x.nShow = SW_SHOWNORMAL;
  if (!ShellExecuteExW(&x)) ask(L"Open this file in your web browser", L"Verdant Studio is in this file:\n" + path, { L"Close" });
}
static bool missing(HRESULT hr) { return hr == HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND); }
static bool held(HRESULT hr) { return hr == HRESULT_FROM_WIN32(ERROR_BUSY) || hr == HRESULT_FROM_WIN32(ERROR_INVALID_STATE); }   // other processes of the engine have the folder
static void down() {   // takes the engine down
  life++; ready = false; coming = File();
  if (ctl) ctl->Close();
  web.reset(); ctl.reset(); env.reset();
}
static void ends(bool yes) { closing = yes; SetWindowLongPtrW(win, GWLP_USERDATA, yes); }   // the second one is for second(). That a window is hidden says nothing: Windows puts one of its own in the place of one that does not answer
static void begin();
static void giveUp(HRESULT hr, bool crashed) {   // more tries do not help
  bool none = missing(hr) && !crashed && !locked;
  std::wstring text; int a;
  KillTimer(win, T_SLOW);
  note(L"gave up: 0x%08lX", hr);
  if (crashed) {
    a = ask(L"Verdant Studio has stopped several times", std::wstring(L"Microsoft Edge WebView2, the part of Windows that draws this window, went down four times within ten minutes. Your designs are still here")
      + (wipes ? L", but this computer throws them away when you sign out" : L"") + L".\n\n"
      L"You can also open the program in your web browser. It works the same there." + along(), { L"Start again", L"Open in the web browser", L"Close" }, true);
    if (a == 1 && !closing) { crashes[0] = crashes[1] = crashes[2] = 0; tries = 0; begin(); return; }
    a--;   // from here on as below
  } else {
    if (locked) text = L"Its own window needs a folder for your designs, and Windows does not let it write into " + (store.empty() ? std::wstring(L"the folder for the data of programs") : store) + L". " + why(hr);
    else if (none) text = L"Its own window needs Microsoft Edge WebView2, a free part of Windows that is not on this computer. You can get it from Microsoft: install it, then start Verdant Studio again.";
    else text = L"Its own window did not open, because Microsoft Edge WebView2 did not start. " + why(hr);
    if (held(hr)) text += L"\n\nIts files are still in use, perhaps by another user of this computer. Restarting Windows helps.";
    if (wipes && ran) text += L"\n\nYour designs are still here, but this computer throws them away when you sign out.";
    text += L"\n\nIn the web browser the program works the same." + along();
    a = none ? ask(L"Verdant Studio can open in your web browser", text, { L"Open in the web browser", L"Get WebView2 from Microsoft", L"Close" }) : ask(L"Verdant Studio can open in your web browser", text, { L"Open in the web browser", L"Close" });
  }
  if (closing) return;
  ends(true);
  if (a == 1) inBrowser();
  if (a == 2 && none) ShellExecuteW(nullptr, L"open", WEBVIEW2, nullptr, nullptr, SW_SHOWNORMAL);
  down();
  DestroyWindow(win);
}

/* ------------------------------------------------------------------ the engine */
/* WebView2Loader.dll does this for other programs. It would be a second file beside the .exe, so the program looks for the engine itself, in the same place. If the version that is named there has just been
 * replaced by an update, the newest one beside it */
static std::wstring engine() {
  static const wchar_t PART[] = L"\\EBWebView\\x64\\EmbeddedBrowserWebView.dll";
  for (HKEY root : { HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER }) {
    HKEY k; wchar_t value[1024]; DWORD n = sizeof value - sizeof *value, type = 0;
    if (RegOpenKeyExW(root, L"Software\\Microsoft\\EdgeUpdate\\ClientState\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}", 0, KEY_QUERY_VALUE | KEY_WOW64_32KEY, &k)) continue;
    LONG e = RegQueryValueExW(k, L"EBWebView", nullptr, &type, (BYTE *)value, &n);
    RegCloseKey(k);
    if (e || type != REG_SZ) continue;
    value[n / sizeof *value] = 0;
    std::wstring dir = value;
    while (!dir.empty() && dir.back() == L'\\') dir.pop_back();
    if (dir.empty()) continue;
    if (!there(dir + PART)) {
      std::wstring beside = folderOf(dir), best;
      WIN32_FIND_DATAW f;
      HANDLE h = FindFirstFileW((beside + L"*").c_str(), &f);
      if (h == INVALID_HANDLE_VALUE) continue;
      do if (iswdigit(f.cFileName[0]) && StrCmpLogicalW(f.cFileName, best.c_str()) > 0 && there(beside + f.cFileName + PART)) best = f.cFileName; while (FindNextFileW(h, &f));
      FindClose(h);
      if (best.empty()) continue;
      dir = beside + best;
    }
    version = baseName(dir);
    return dir + PART;
  }
  return L"";
}

static HRESULT answer(ICoreWebView2WebResourceRequestedEventArgs *a) {   // the page and what it fetches: all of it comes from here
  Ref<ICoreWebView2WebResourceRequest> r; Text uri; DWORD e;
  HRESULT hr = a->get_Request(r.out());
  if (FAILED(hr) || FAILED(hr = r->get_Uri(&uri.s))) return hr;
  std::wstring path = !wcsncmp(uri.s, HOME, wcslen(HOME)) ? uri.s + wcslen(HOME) : L"?";
  std::string made; Bytes b = {}; int code = 200; bool page = path.empty() || path == START;
  if (path.empty()) b = resource(PAGE);
  else if (path == START) b = resource(STARTING);   // here shell.js looks whether the engine still has the designs, then goes on
  else if (path == L"copy") {
    static DWORD said;
    if (!readWhole(copyFile(), made, e, 200000000)) code = e == ERROR_FILE_NOT_FOUND || e == ERROR_PATH_NOT_FOUND ? 404 : 500;
    if (code == 500 && said != e) note(L"the copy of the designs could not be read: error %lu", said = e);   // once: the page asks again and again
  }
  else if (auto g = given.find(wcsncmp(path.c_str(), L"open/", 5) ? 0 : _wtoi(path.c_str() + 5)); g != given.end()) { made.swap(g->second); given.erase(g); }
  else if (path == L"licenses.txt") { Bytes l = resource(PARTS); made = "Verdant Studio for Windows, version " + utf8(VERSION) + "\nshown by Microsoft Edge WebView2 " + utf8(version) + "\n\n" + std::string((const char *)l.at, l.n); }
  else code = 404;
  if (!b.at) b = { (const BYTE *)made.data(), (DWORD)made.size() };
  Ref<IStream> s(SHCreateMemStream(b.at, b.n)); Ref<ICoreWebView2WebResourceResponse> o;
  if (!s) return E_OUTOFMEMORY;
  hr = env->CreateWebResourceResponse(s, code, code == 200 ? L"OK" : code == 404 ? L"Not Found" : L"Internal Server Error", page ? L"Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store" : L"Content-Type: text/plain; charset=utf-8\r\nCache-Control: no-store", o.out());
  return FAILED(hr) ? hr : a->put_Response(o);
}

static HRESULT heard(ICoreWebView2WebMessageReceivedEventArgs *a) {   // from shell.js
  Text from, t;
  if (FAILED(a->get_Source(&from.s)) || !from.s || wcsncmp(from.s, HOME, wcslen(HOME)) || FAILED(a->TryGetWebMessageAsString(&t.s)) || !t.s) return S_OK;
  if (!wcsncmp(t.s, L"data ", 5)) {
    if (!unbase64(t.s + 5, coming.bytes) || coming.bytes.size() > coming.size) coming.bad = true;
    tell(L"next");
  } else if (!wcsncmp(t.s, L"save ", 5) || !wcsncmp(t.s, L"copy ", 5)) {
    wchar_t *end = nullptr;
    coming = File(); coming.copy = *t.s == L'c'; coming.size = wcstoull(t.s + 5, &end, 10);
    if (wchar_t *gap = *end == L' ' ? wcschr(end + 1, L' ') : nullptr) { coming.design.assign(end + 1, gap); coming.name = gap + 1; }
    if (coming.size < 500000000) coming.bytes.reserve((size_t)coming.size); else coming.bad = true;
    if (closing && !coming.copy) PostMessageW(win, WM_STAY, 0, life);
    tell(L"next");
  } else if (!wcscmp(t.s, L"done")) {   // from here on it does not matter what becomes of the page
    File &to = coming.copy ? toKeep : toSave;
    if (coming.bytes.size() != coming.size) coming.bad = true;
    to = std::move(coming); to.whole = true; coming = File();
    PostMessageW(win, WM_NEXT, 0, 0);
  } else if (!wcscmp(t.s, L"ready")) PostMessageW(win, WM_READY, 0, life);
  else if (!wcsncmp(t.s, L"left", 4) || !wcsncmp(t.s, L"safe", 4)) {
    brief = !wcscmp(t.s + 4, L" short"); loose = wcsncmp(t.s + 4, L" loose ", 7) ? L"" : t.s + 11;
    if (*t.s == L's') safe = true; else PostMessageW(win, WM_FINISH, brief, life);
  }
  else if (!wcsncmp(t.s, L"from ", 5)) {   // a design was opened in the page. It does not know where the file lies, but the engine does
    Ref<ICoreWebView2WebMessageReceivedEventArgs2> more; Ref<ICoreWebView2ObjectCollectionView> files; Ref<IUnknown> one; Ref<ICoreWebView2File> file; Text path;
    if (AS(a, ICoreWebView2WebMessageReceivedEventArgs2, more) && SUCCEEDED(more->get_AdditionalObjects(files.out())) && files && SUCCEEDED(files->GetValueAtIndex(0, one.out())) && AS(one, ICoreWebView2File, file)) file->get_Path(&path.s);
    cameFrom(utf8(t.s + 5), path.s ? path.s : L"");   // without it Save begins anew, and not with the file of another version
  }
  else if (!wcsncmp(t.s, L"opened ", 7)) { const wchar_t *id = wcschr(t.s + 7, L' '); if (auto o = origins.find(_wtoi(t.s + 7)); id && o != origins.end()) cameFrom(utf8(id + 1), o->second); }
  else if (!wcscmp(t.s, L"back")) note(L"the engine had lost designs; they came back from the copy");
  return S_OK;
}

static void size(bool on) {   // the engine fills the window, and rests while that is minimized
  static RECT r;
  if (on) GetClientRect(win, &r);
  if (!ctl) return;
  ctl->put_Bounds(r);   // also minimized, from before: a page that never had a size does not start
  if (on != shown) ctl->put_IsVisible(shown = on);
}
static void failed(int mine, HRESULT hr) { PostMessageW(win, WM_FAILED, (WPARAM)hr, mine); }

static HRESULT setUp(ICoreWebView2Controller *c) {
  EventRegistrationToken t;
  HRESULT hr;
  int mine = life;
  ctl.keep(c);
  if (FAILED(hr = ctl->get_CoreWebView2(web.out()))) return hr;

  /* a drawing program, not a browser: no F5, no Ctrl+P, no find bar, no tools for web pages, and it does not remember what is typed into the fields. Newer settings are missing in an old engine.
   * The pinch zoom has to stay: switched off, a pinch on the touchpad does not even reach the plan. shell.js keeps it from the rest of the page */
  Ref<ICoreWebView2Settings> s; Ref<ICoreWebView2Settings3> s3; Ref<ICoreWebView2Settings4> s4; Ref<ICoreWebView2Settings6> s6; Ref<ICoreWebView2Settings8> s8; Ref<ICoreWebView2Controller2> c2;
  if (SUCCEEDED(web->get_Settings(s.out()))) {
    s->put_AreDevToolsEnabled(FALSE); s->put_IsStatusBarEnabled(FALSE); s->put_AreHostObjectsAllowed(FALSE); s->put_IsZoomControlEnabled(FALSE); s->put_IsBuiltInErrorPageEnabled(FALSE);
    if (AS(s, ICoreWebView2Settings3, s3)) s3->put_AreBrowserAcceleratorKeysEnabled(FALSE);
    if (AS(s, ICoreWebView2Settings4, s4)) { s4->put_IsGeneralAutofillEnabled(FALSE); s4->put_IsPasswordAutosaveEnabled(FALSE); }
    if (AS(s, ICoreWebView2Settings6, s6)) s6->put_IsSwipeNavigationEnabled(FALSE);
    if (AS(s, ICoreWebView2Settings8, s8)) s8->put_IsReputationCheckingRequired(FALSE);   // SmartScreen would ask Microsoft about an address that is not on the network
  }
  if (AS(ctl, ICoreWebView2Controller2, c2)) c2->put_DefaultBackgroundColor({ 255, GetRValue(DARK), GetGValue(DARK), GetBValue(DARK) });   // no white flash

  web->add_WebResourceRequested(ON(ICoreWebView2WebResourceRequestedEventHandler, [](ICoreWebView2 *, ICoreWebView2WebResourceRequestedEventArgs *a) { return answer(a); }), &t);
  if (FAILED(hr = web->AddWebResourceRequestedFilter((std::wstring(HOME) + L"*").c_str(), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL))) return hr;
  web->add_WebMessageReceived(ON(ICoreWebView2WebMessageReceivedEventHandler, [](ICoreWebView2 *, ICoreWebView2WebMessageReceivedEventArgs *a) { return heard(a); }), &t);
  web->add_NavigationStarting(ON(ICoreWebView2NavigationStartingEventHandler, [](ICoreWebView2 *, ICoreWebView2NavigationStartingEventArgs *a) {   // nothing takes the place of the program
    Text u;
    if (FAILED(a->get_Uri(&u.s)) || (std::wstring(u.s) != HOME && std::wstring(u.s) != std::wstring(HOME) + START)) a->put_Cancel(TRUE);
    return S_OK;
  }), &t);
  web->add_NavigationCompleted(ON(ICoreWebView2NavigationCompletedEventHandler, [mine](ICoreWebView2 *, ICoreWebView2NavigationCompletedEventArgs *a) {
    BOOL ok = TRUE; COREWEBVIEW2_WEB_ERROR_STATUS e = COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN;
    a->get_WebErrorStatus(&e);
    if (SUCCEEDED(a->get_IsSuccess(&ok)) && !ok && !ready && e != COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED) { note(L"the page did not load: %d", e); failed(mine, E_FAIL); }
    return S_OK;
  }), &t);
  web->add_NewWindowRequested(ON(ICoreWebView2NewWindowRequestedEventHandler, [](ICoreWebView2 *, ICoreWebView2NewWindowRequestedEventArgs *a) { return a->put_Handled(TRUE); }), &t);   // the page has no links to elsewhere
  web->add_PermissionRequested(ON(ICoreWebView2PermissionRequestedEventHandler, [](ICoreWebView2 *, ICoreWebView2PermissionRequestedEventArgs *a) { return a->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY); }), &t);
  web->add_DocumentTitleChanged(ON(ICoreWebView2DocumentTitleChangedEventHandler, [](ICoreWebView2 *w, IUnknown *) {   // “Front yard · Verdant Studio”
    Text s;
    if (SUCCEEDED(w->get_DocumentTitle(&s.s)) && s.s && *s.s && !wcsstr(s.s, L"verdant-studio.localhost")) SetWindowTextW(win, s.s);
    return S_OK;
  }), &t);
  web->add_ProcessFailed(ON(ICoreWebView2ProcessFailedEventHandler, [mine](ICoreWebView2 *, ICoreWebView2ProcessFailedEventArgs *a) {
    COREWEBVIEW2_PROCESS_FAILED_KIND k; COREWEBVIEW2_PROCESS_FAILED_REASON r = COREWEBVIEW2_PROCESS_FAILED_REASON_UNEXPECTED; int code = 0; Ref<ICoreWebView2ProcessFailedEventArgs2> a2;
    if (FAILED(a->get_ProcessFailedKind(&k))) return S_OK;
    if (AS(a, ICoreWebView2ProcessFailedEventArgs2, a2)) { a2->get_Reason(&r); a2->get_ExitCode(&code); }
    note(L"a part of the engine failed: kind %d, reason %d, code %d", k, r, code);
    if (k == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED || k == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED) failed(mine, k == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED && unkept ? E_PENDING : E_ABORT);
    /* The others start again by themselves; a page that does not answer is only busy with a big plan. But one of them can be the one that keeps the designs, and it comes back with what was on the disk */
    if (k == COREWEBVIEW2_PROCESS_FAILED_KIND_UTILITY_PROCESS_EXITED) SetTimer(win, T_KEEP, 1500, nullptr);
    return S_OK;
  }), &t);
  ctl->add_AcceleratorKeyPressed(ON(ICoreWebView2AcceleratorKeyPressedEventHandler, [](ICoreWebView2Controller *, ICoreWebView2AcceleratorKeyPressedEventArgs *a) {   // what belongs to the window
    COREWEBVIEW2_KEY_EVENT_KIND k; UINT key = 0; COREWEBVIEW2_PHYSICAL_KEY_STATUS held = {};
    if (FAILED(a->get_KeyEventKind(&k)) || FAILED(a->get_VirtualKey(&key))) return S_OK;
    bool alt = k == COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN;
    if (alt && key == VK_F4) { a->put_Handled(TRUE); PostMessageW(win, WM_CLOSE, 0, 0); }
    if (alt && key == VK_SPACE) { a->put_Handled(TRUE); PostMessageW(win, WM_SYSCOMMAND, SC_KEYMENU, L' '); }
    if (k == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && key == VK_F11) { a->put_Handled(TRUE); a->get_PhysicalKeyStatus(&held); if (!held.WasKeyDown) PostMessageW(win, WM_KEYDOWN, VK_F11, 0); }
    return S_OK;
  }), &t);

  shown = false; size(!IsIconic(win));
  return web->AddScriptToExecuteOnDocumentCreated(wide(resource(SHELL)).c_str(), ON(ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler, [mine](HRESULT hr, LPCWSTR) {   // only now is the script there for the next page
    if (mine != life || !web) return S_OK;
    if (SUCCEEDED(hr)) hr = web->Navigate((std::wstring(HOME) + START).c_str());
    if (FAILED(hr)) failed(mine, hr);
    return S_OK;
  }));
}

static HRESULT start() {
  if (locked) return HRESULT_FROM_WIN32(locked);
  std::wstring dll = engine();
  if (dll.empty()) return HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND);
  HMODULE m = LoadLibraryExW(dll.c_str(), nullptr, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
  if (!m) return HRESULT_FROM_WIN32(GetLastError());
  typedef HRESULT (STDMETHODCALLTYPE *Create)(bool, int, const wchar_t *, IUnknown *, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *);
  Create create = (Create)(void *)GetProcAddress(m, "CreateWebViewEnvironmentWithOptionsInternal");
  if (!create) return HRESULT_FROM_WIN32(ERROR_PROC_NOT_FOUND);
  int mine = life;
  return create(true, 0, store.c_str(), nullptr, ON(ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, [mine](HRESULT hr, ICoreWebView2Environment *e) -> HRESULT {
    if (closing || mine != life || env) return S_OK;   // some versions of the engine call a second time, with nothing in their hands
    if (SUCCEEDED(hr) && e) {
      Ref<ICoreWebView2Environment5> e5; EventRegistrationToken t;
      env.keep(e);
      watched = AS(e, ICoreWebView2Environment5, e5) && SUCCEEDED(e5->add_BrowserProcessExited(ON(ICoreWebView2BrowserProcessExitedEventHandler, [mine](ICoreWebView2Environment *, ICoreWebView2BrowserProcessExitedEventArgs *) {
        if (closing && !(wipes && ready && !ending)) PostMessageW(win, WM_OVER, 0, 0); else failed(mine, E_ABORT);   // the end, or it went without another word, perhaps before the page could say whether something would be lost
        return S_OK;
      }), &t));
      hr = env->CreateCoreWebView2Controller(win, ON(ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, [mine](HRESULT hr, ICoreWebView2Controller *c) -> HRESULT {
        if (closing || mine != life || ctl) return S_OK;
        if (SUCCEEDED(hr) && c) hr = setUp(c); else if (SUCCEEDED(hr)) hr = E_FAIL;
        if (FAILED(hr)) failed(mine, hr);
        return S_OK;
      }));
    } else if (SUCCEEDED(hr)) hr = E_FAIL;
    if (FAILED(hr)) failed(mine, hr);
    return S_OK;
  }));
}
static void begin() {
  if (!tries) { slow = false; SetTimer(win, T_SLOW, 12000, nullptr); }
  HRESULT hr = start();
  if (FAILED(hr)) failed(life, hr);
}

/* The start has failed, or a part of the engine has gone while somebody was drawing. The page has kept what was drawn, so everything begins anew, as Microsoft recommends: an update may just have replaced the
 * engine, or its processes of the last time still hold the folder. That one gets a minute; everything else about eight seconds. If the page goes for the fourth time in ten minutes, the web browser is the
 * better place.
 * The engine's folder can also be damaged, and then it does not start on any other day either. So once with a new one: the designs come back from the copy. If that does not help, the old one takes its place
 * again, and the new one stays there under another name, so that this is not tried at every start */
static std::wstring away;   // where the folder of the engine was put, until the engine has started without it
static bool move(const std::wstring &from, const std::wstring &to) {   // the processes of the engine can hold it for a moment
  return !aside([&] { for (int i = 0; i < 20 && there(from); i++) { if (MoveFileExW(from.c_str(), to.c_str(), 0)) return 0ul; Sleep(150); } return 1ul; }, L"");
}
static bool renew(HRESULT hr) {
  const std::wstring own = store + L"\\EBWebView", vain = own + L" new", to = own + L" " + std::to_wstring(GetTickCount64());
  if (away.empty() && !ran && !locked && !missing(hr) && !there(vain) && intact() && move(own, to)) { away = to; note(L"a new folder for the engine"); return true; }
  if (!away.empty()) { if (!move(own, vain)) CreateDirectoryW(vain.c_str(), nullptr); if (move(away, own)) note(L"the old folder is back"); away.clear(); }
  return false;
}
static void again(HRESULT hr) {
  ULONGLONG now = GetTickCount64();
  bool crash = ready, stay = crash && hr == E_PENDING;   // only the page has gone, and the disk is full. What the engine could not write is still in its memory, so the page begins anew in the same one
  if (stay) { ready = false; afloat = true; coming = File(); } else down();
  if (!IsWindowEnabled(win)) EnableWindow(win, TRUE);   // the engine's Open window went with it
  if (wantClose && !toSave.whole && !(wipes && ran)) { leave(); return; }   // X was pressed, and there is no page any more that has something to write. Where everything is thrown away it has to come back first and say what is in no file
  InvalidateRect(win, nullptr, TRUE);
  if (crash) {
    if (crashes[0] && now - crashes[0] < 600000) { if (stay) down(); giveUp(hr, true); return; }
    crashes[0] = crashes[1]; crashes[1] = crashes[2]; crashes[2] = now;
    tries = 0; slow = false; SetTimer(win, T_SLOW, 12000, nullptr);   // begin() finds a second try and would not set it
    if (stay) { if (SUCCEEDED(web->Navigate((std::wstring(HOME) + START).c_str()))) return; down(); }
  } else note(L"the start failed: 0x%08lX", hr);
  if (!tries) since = now;
  if (!crash && (locked || (missing(hr) && fresh && !ran) || now - since > (held(hr) ? 60000u : 8000u))) {
    bool anew = renew(hr);
    if (closing) return;
    if (wantClose && !(wipes && ran)) { leave(); return; }
    if (anew) { tries = 0; begin(); } else giveUp(hr, false);
    return;
  }
  SetTimer(win, T_AGAIN, held(hr) || tries > 3 ? 500 : 500u << tries, nullptr);
  tries++;
}

/* ------------------------------------------------------------------ the window */
static std::wstring placeFile() { return store + L"\\window.txt"; }
static void keepPlace() {
  WINDOWPLACEMENT p = { sizeof p, 0, 0, {}, {}, {} };
  if (GetWindowLongW(win, GWL_STYLE) & WS_CAPTION) GetWindowPlacement(win, &p); else p = before;
  RECT r = p.rcNormalPosition; char t[100];
  int n = snprintf(t, sizeof t, "%ld %ld %ld %ld %d\n", r.left, r.top, r.right, r.bottom, p.showCmd == SW_SHOWMAXIMIZED || (p.showCmd == SW_SHOWMINIMIZED && (p.flags & WPF_RESTORETOMAXIMIZED)));
  if (!store.empty() && r.right > r.left) writeWhole(placeFile(), t, n);
}
static void place() {   // where it was the last time, if its title bar can still be taken hold of there; the first time as big as the screen. Never minimized, whatever the shortcut says: the engine does not start well in there
  WINDOWPLACEMENT p = { sizeof p, 0, 0, {}, {}, {} };
  std::string t; DWORD e; RECT r; int big = 1;
  GetWindowPlacement(win, &p);
  if (readWhole(placeFile(), t, e) && sscanf(t.c_str(), "%ld %ld %ld %ld %d", &r.left, &r.top, &r.right, &r.bottom, &big) == 5 && r.right - r.left >= 300 && r.bottom - r.top >= 200
      && MonitorFromPoint({ (r.left + r.right) / 2, r.top + 20 }, MONITOR_DEFAULTTONULL) && (big || MonitorFromPoint({ r.right - 40, r.top + 20 }, MONITOR_DEFAULTTONULL))) p.rcNormalPosition = r;
  if (big) p.flags |= WPF_RESTORETOMAXIMIZED;
  p.showCmd = SW_HIDE; SetWindowPlacement(win, &p);   // on a screen with another scaling Windows changes the size of a window that comes there. So first there, then the size
  p.showCmd = big ? SW_SHOWMAXIMIZED : SW_SHOWNORMAL; SetWindowPlacement(win, &p);
}
static void fullScreen() {
  LONG style = GetWindowLongW(win, GWL_STYLE);
  MONITORINFO m = { sizeof m, {}, {}, 0 };
  if (style & WS_CAPTION) {
    if (!GetWindowPlacement(win, &before) || !GetMonitorInfoW(MonitorFromWindow(win, MONITOR_DEFAULTTONEAREST), &m)) return;
    if (IsZoomed(win)) ShowWindow(win, SW_RESTORE);   // out of the maximized state first, as Chrome does it: otherwise the taskbar can stay, and the way back goes wrong
    SetWindowLongW(win, GWL_STYLE, GetWindowLongW(win, GWL_STYLE) & ~WS_OVERLAPPEDWINDOW);
    SetWindowPos(win, HWND_TOP, m.rcMonitor.left, m.rcMonitor.top, m.rcMonitor.right - m.rcMonitor.left, m.rcMonitor.bottom - m.rcMonitor.top, SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
    tell(L"hint Press F11 to leave full screen");   // there is no title bar any more that could be clicked
  } else {
    SetWindowLongW(win, GWL_STYLE, style | WS_OVERLAPPEDWINDOW);
    SetWindowPlacement(win, &before);
    SetWindowPos(win, nullptr, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
  }
}
static void dark() {   // the title bar in the color of the page: dark from Windows 10 on, the exact color in Windows 11
  HIGHCONTRASTW hc = { sizeof hc, 0, nullptr };
  if (SystemParametersInfoW(SPI_GETHIGHCONTRAST, sizeof hc, &hc, 0) && (hc.dwFlags & HCF_HIGHCONTRASTON)) return;   // then the user's own colors
  auto set = fromWindows<HRESULT (WINAPI *)(HWND, DWORD, const void *, DWORD)>(L"dwmapi.dll", "DwmSetWindowAttribute");
  BOOL on = TRUE;
  if (!set) return;
  if (FAILED(set(win, 20, &on, sizeof on))) set(win, 19, &on, sizeof on);   // DWMWA_USE_IMMERSIVE_DARK_MODE had another number before Windows 10 2004
  set(win, 35, &DARK, sizeof DARK); set(win, 36, &LIGHT, sizeof LIGHT);     // DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR
}
static HICON icon(int n) { HICON h = nullptr; LoadIconWithScaleDown(GetModuleHandleW(nullptr), MAKEINTRESOURCEW(ICON), n, n, &h); return h; }
static void icons() {
  static HICON have[2];
  for (int big = 0; big < 2; big++) {
    HICON h = icon(GetSystemMetricsForDpi(big ? SM_CXICON : SM_CXSMICON, GetDpiForWindow(win)));
    if (!h) continue;
    SendMessageW(win, WM_SETICON, big ? ICON_BIG : ICON_SMALL, (LPARAM)h);
    if (have[big]) DestroyIcon(have[big]);
    have[big] = h;
  }
}
static void paint(HDC dc) {   // until the engine is there. After that start.html looks the same
  RECT r; GetClientRect(win, &r);
  int dpi = GetDpiForWindow(win), k = MulDiv(64, dpi, 96), y = (r.bottom - MulDiv(150, dpi, 96)) / 2;
  if (HICON h = icon(k)) { DrawIconEx(dc, (r.right - k) / 2, y, h, k, k, 0, nullptr, DI_NORMAL); DestroyIcon(h); }
  SetBkMode(dc, TRANSPARENT);
  for (int i = 0; i < 2; i++) {
    HFONT f = CreateFontW(-MulDiv(i ? 15 : 24, dpi, 96), 0, 0, 0, i ? FW_NORMAL : FW_SEMIBOLD, 0, 0, 0, DEFAULT_CHARSET, 0, 0, CLEARTYPE_QUALITY, 0, L"Segoe UI");
    HGDIOBJ was = SelectObject(dc, f);
    RECT t = { 0, y + MulDiv(i ? 122 : 80, dpi, 96), r.right, r.bottom };
    SetTextColor(dc, i ? MUTED : LIGHT);
    DrawTextW(dc, i ? wantClose ? L"Closing\x2026" : slow ? L"Still starting. The first time can take a minute." : L"Starting\x2026" : NAME, -1, &t, DT_CENTER | DT_SINGLELINE | DT_NOPREFIX);
    SelectObject(dc, was); DeleteObject(f);
  }
}
static void toFront() {
  if (IsIconic(win)) ShowWindow(win, SW_RESTORE);
  SetForegroundWindow(GetLastActivePopup(win));   // the Save window, if one is open
}
static void stopWaiting() { if (asking && patience) PostMessageW(asking, TDM_CLICK_BUTTON, 101, 0); }

/* The end. The window is gone at once. The page writes its last changes and sends the last copy of the designs; when it has answered, the engine closes; and when the processes of the engine have ended, so does
 * the program. Until then they hold the folder, and a program that is started again waits, see second().
 * When something would be lost, WM_FINISH asks before that. On a computer where that is likely the window stays until then */
static void shut() {
  KillTimer(win, T_CLOSE); ShowWindow(win, SW_HIDE);
  if (!ctl || !watched) { down(); DestroyWindow(win); return; }
  ready = false;
  ctl->Close(); web.reset(); ctl.reset();   // the environment stays, it has the event for the end of the processes
  SetTimer(win, T_OVER, 5000, nullptr);
}
static void leave() {
  ends(true); keepPlace();
  KillTimer(win, T_SLOW); KillTimer(win, T_AGAIN);
  if (!web || !ready || FAILED(trouble)) { shut(); return; }
  if (!wipes && !unkept) ShowWindow(win, SW_HIDE);
  tell(wipes || afloat ? L"leave wipes" : L"leave"); SetTimer(win, T_CLOSE, 10000, nullptr);   // a big plan can keep the page busy for a while
}
/* true: something would be lost, and the person wants to go back. What is in a file is not lost: whoever has gone back and pressed Save is not asked again */
static bool stays(bool shortOfRoom) {   // shortOfRoom: the page could not keep the plan that is on the screen
  bool some = !loose.empty() && (wipes || unkept);
  std::wstring text = L"There is no room left for all your designs in this program.\n\nGo back, press Save and keep your design as a file. Then you can delete old designs under File \x2192 My designs.";
  if (ending || (!some && !shortOfRoom)) return false;
  if (some) text = (wipes ? L"This computer throws away what the program keeps when you sign out. In no file yet: " : L"There is no room left on the disk of this computer. In no file yet: ") + loose
      + L".\n\nGo back and press Save, for example to a USB drive. Designs that are not on the screen are under File \x2192 My designs.";
  ends(false); wantClose = false; KillTimer(win, T_CLOSE); ShowWindow(win, IsIconic(win) ? SW_RESTORE : SW_SHOW);
  std::wstring had = toOpen; bool back = ask(some && wipes ? L"Save your designs before you close" : L"Your last changes may be lost", text, { L"Go back", L"Close anyway" }, true) != 2;
  if (closing) return true;   // meanwhile Windows has shut down, and that goes its own way
  if (toOpen != had) back = true;   // meanwhile the program was started again with a file: that wants the window
  if (!back) ends(true);
  return back;
}

static LRESULT CALLBACK proc(HWND w, UINT m, WPARAM wp, LPARAM lp) {
  if (!win) win = w;
  switch (m) {
    case WM_SIZE:
      size(wp != SIZE_MINIMIZED);
      if (wp != SIZE_MINIMIZED && !(GetWindowLongW(w, GWL_STYLE) & WS_CAPTION)) PostMessageW(w, WM_DISPLAYCHANGE, 0, 0);   // in full screen: the screen may have changed while the window was minimized
      return 0;
    case WM_MOVE: case WM_MOVING:
      if (ctl) ctl->NotifyParentWindowPositionChanged();
      break;
    case WM_ACTIVATE:   // the engine does not take the keyboard by itself: not after the start, not after Alt+Tab, not after a dialog
      if (LOWORD(wp) != WA_INACTIVE && !HIWORD(wp)) PostMessageW(w, WM_FOCUS, 0, 0);
      break;
    case WM_SETFOCUS: PostMessageW(w, WM_FOCUS, 0, 0); return 0;
    case WM_ENABLE:
      if (wp) { PostMessageW(w, WM_FOCUS, 0, 0); PostMessageW(w, WM_NEXT, 0, 0); }
      return 0;
    case WM_FOCUS:   // later, when the window is ready for it: the engine refuses while it is still disabled
      if (ctl && ready && IsWindowEnabled(w) && GetForegroundWindow() == w) ctl->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
      return 0;
    case WM_SYSCOMMAND:
      if ((wp & 0xFFF0) == SC_KEYMENU && !lp) return 0;   // Alt alone would open a menu that nobody sees and swallow the next key. The plan uses Alt
      break;
    case WM_DISPLAYCHANGE: case WM_DPICHANGED: {   // a projector was plugged in or out, perhaps. In full screen the window is always as big as the screen
      MONITORINFO i = { sizeof i, {}, {}, 0 };
      const RECT *r = m == WM_DPICHANGED ? (const RECT *)lp : nullptr;
      if (!(GetWindowLongW(w, GWL_STYLE) & WS_CAPTION) && !IsIconic(w) && GetMonitorInfoW(MonitorFromWindow(w, MONITOR_DEFAULTTONEAREST), &i)) r = &i.rcMonitor;
      if (r) SetWindowPos(w, nullptr, r->left, r->top, r->right - r->left, r->bottom - r->top, SWP_NOZORDER | SWP_NOACTIVATE);
      if (m == WM_DISPLAYCHANGE) break;
      icons();
      return 0;
    }
    case WM_GETMINMAXINFO: {
      int dpi = GetDpiForWindow(w);
      ((MINMAXINFO *)lp)->ptMinTrackSize = { MulDiv(480, dpi, 96), MulDiv(360, dpi, 96) };
      return 0;
    }
    case WM_ERASEBKGND: {
      RECT r; GetClientRect(w, &r);
      HBRUSH b = CreateSolidBrush(DARK); FillRect((HDC)wp, &r, b); DeleteObject(b);
      return 1;
    }
    case WM_PAINT: {
      PAINTSTRUCT ps; HDC dc = BeginPaint(w, &ps);
      if (!ready) paint(dc);
      EndPaint(w, &ps);
      return 0;
    }
    case WM_KEYDOWN:
      if (wp == VK_F11 && !(lp & 1 << 30)) fullScreen();   // not again and again while it is held down
      return 0;
    case WM_TIMER:
      if (wp == T_CLOSE) shut();
      if (wp == T_OVER) { note(L"the engine did not end"); down(); DestroyWindow(w); }
      if (wp == T_AGAIN) { KillTimer(w, T_AGAIN); if (!closing) begin(); }
      if (wp == T_KEEP) { KillTimer(w, T_KEEP); if (ready && !closing) tell(L"keep"); }
      if (wp == T_SLOW && !ready && !closing && !busy) {
        if (!slow) { slow = true; note(L"a slow start"); InvalidateRect(w, nullptr, TRUE); SetTimer(w, T_SLOW, 30000, nullptr); return 0; }
        if (tries > 1 && GetTickCount64() - since < 60000) return 0;   // it is being tried again and again, because its folder is in use. That ends by itself after a minute, and the question would only flash
        patience = true;
        int a = ask(L"Verdant Studio is still starting", L"This takes longer than usual. You can wait, or open the program in your web browser, where it works the same." + along(), { L"Wait", L"Open in the web browser" });
        patience = false;
        if (a == 2 && !ready && !closing) { inBrowser(); if (!closing) leave(); return 0; }
        if (!ready) SetTimer(w, T_SLOW, 30000, nullptr);   // half a minute from the answer on, not from the question
        next();
      }
      return 0;
    case WM_READY:
      if ((int)lp != life || closing) return 0;
      KillTimer(w, T_SLOW);
      if (!ran || tries) note(L"the page is there");
      ready = ran = true; tries = 0; away.clear();
      stopWaiting();
      InvalidateRect(w, nullptr, TRUE);
      PostMessageW(w, WM_FOCUS, 0, 0);
      if (forgetful) { forgetful = false; tell(L"hint Your designs may be gone from this computer when you sign out. Use Save to keep them as files, for example on a USB drive."); }
      next();
      return 0;
    case WM_FAILED:
      if ((int)lp != life) return 0;
      if (closing && wipes && ready && !ending) { ends(false); KillTimer(w, T_CLOSE); wantClose = true; }   // the page has gone while it was to say whether something would be lost: it comes back first, see again()
      if (closing) { if (ctl) shut(); return 0; }   // the page has gone while it was to write its last changes: there is nothing left to wait for
      trouble = (HRESULT)wp; stopWaiting(); next();
      return 0;
    case WM_NEXT:
      if (toKeep.whole) keepCopy();
      next();
      return 0;
    case WM_FINISH:
      if ((int)lp != life || !closing || !ctl) return 0;
      if (!stays(wp)) shut(); else if (!closing) { PostMessageW(w, WM_FOCUS, 0, 0); next(); }
      return 0;
    case WM_OVER: down(); DestroyWindow(w); return 0;
    case WM_COPYDATA: {   // the program was started a second time, perhaps with a file
      const COPYDATASTRUCT *c = (const COPYDATASTRUCT *)lp;
      if (c->dwData != OPEN_FILE || closing) return FALSE;
      if (c->cbData >= sizeof(wchar_t)) toOpen += (toOpen.empty() ? L"" : L"|") + std::wstring((const wchar_t *)c->lpData, c->cbData / sizeof(wchar_t));   // another one may be waiting already
      wantClose = false; if (!ready) InvalidateRect(w, nullptr, TRUE);   // it was to close as soon as a file is written, and now somebody wants it again
      toFront();
      PostMessageW(w, WM_NEXT, 0, 0);
      return TRUE;
    }
    case WM_STAY:   // Save was pressed before X, and the page got to it only now: a file before it was still being written, or the plan is heavy. So it is X once more, now that the file is known
      if ((int)lp != life || !closing || ending || !ctl) return 0;
      ends(false); wantClose = false; KillTimer(w, T_CLOSE); ShowWindow(w, IsIconic(w) ? SW_RESTORE : SW_SHOW);
      [[fallthrough]];
    case WM_CLOSE:
      if (closing) return 0;
      if (!IsWindowEnabled(w)) { MessageBeep(MB_OK); SetForegroundWindow(GetLastActivePopup(w)); return 0; }   // a Save or Open window is waiting for an answer
      if (!wantClose) pressed = GetTickCount64();
      if (busy || ((!wantClose || GetTickCount64() - pressed < (ready ? 1000u : 10000u)) && (toSave.whole || !coming.name.empty() || (wipes && ran && !ready)))) {   // also a file that is on its way from the page: its Save window comes in a moment; and a page that is coming back and has to say whether something would be lost, which takes some seconds. A second X closes it all the same, but a double-click is one X, and so is Alt+F4 held down for a moment
        wantClose = true; if (ready) tell(L"hint It closes as soon as this is done"); else InvalidateRect(w, nullptr, TRUE);
        if (toSave.whole) PostMessageW(w, WM_NEXT, 0, 0);
        return 0;
      }
      leave();
      return 0;
    case WM_POWERBROADCAST:   // the computer goes to sleep, and the battery may run out: everything to the disk
      if (wp == PBT_APMSUSPEND && ready && !closing) tell(L"keep");
      return TRUE;
    case WM_QUERYENDSESSION: {   // the same before Windows shuts down, and the answer waits for it: soon after that the engine is gone
      auto keep = [&] { if (ready && !closing) { safe = false; tell(wipes || afloat ? L"keep wipes" : L"keep"); busy++; wait(nullptr, 2000, safe); busy--; PostMessageW(w, WM_NEXT, 0, 0); } };
      ending = true; brief = false; loose.clear(); ShutdownBlockReasonDestroy(w); keep();
      if (landing == 1) {   // a file is still on its way to a USB drive or a network folder, and it would be lost with the program. After five seconds Windows shows this line and lets the person decide
        ShutdownBlockReasonCreate(w, L"A file is still being saved.");
        for (ULONGLONG end = GetTickCount64() + 30000; landing == 1 && IsWindow(w) && GetTickCount64() < end;) wait(nullptr, 50);
        ShutdownBlockReasonDestroy(w);
      }
      if (landing == 2) { landing = 3; brief = false; loose.clear(); tell(L"saved"); keep(); }   // saveFile() goes on only after the answer, but what the page says now depends on it
      if (closing || lp & ENDSESSION_CRITICAL || (!brief && (loose.empty() || !(wipes || unkept)))) return TRUE;
      ShutdownBlockReasonCreate(w, brief ? L"Press Cancel, then Save. This program has no room left for your design." : (L"Press Cancel, then Save. In no file yet: " + loose).c_str());   // as in stays(), but here Windows asks: it shows this with “Sign out anyway” and “Cancel”
      if (brief) tell(L"show");   // it may wait behind another tab
      ending = false; return FALSE;   // it is called off, unless WM_ENDSESSION says otherwise. That one is promised only to a program that said yes
    }
    case WM_ENDSESSION:   // after this Windows may end the program at any time, and after some five seconds it does so anyway
      ending = wp; ShutdownBlockReasonDestroy(w);
      if (!wp) { PostMessageW(w, WM_NEXT, 0, 0); return 0; }   // called off
      if (!closing) leave();
      wait(nullptr, 4000);   // until the window is gone. It can also be the installer of a new engine that asks, and that one waits for the end of the program
      return 0;
    case WM_DESTROY: PostQuitMessage(0); return 0;
  }
  return DefWindowProcW(w, m, wp, lp);
}

/* Only one of it runs, for two would write over each other's designs. A second start brings the window to the front and hands over its file. While the first one is still closing, it waits and then starts
 * itself */
static bool second(HANDLE &only) {
  static const wchar_t RUNNING[] = L"Local\\VerdantStudio.Running";
  only = CreateMutexW(nullptr, FALSE, RUNNING);
  bool barred = !only && GetLastError() == ERROR_ACCESS_DENIED, mine = false;   // the first one runs as administrator; it has gone, and this one is the first
  for (ULONGLONG end = GetTickCount64() + 25000; (only || barred) && GetTickCount64() < end;) {
    if (barred || mine) Sleep(200); else { DWORD r = WaitForSingleObject(only, 200); mine = r == WAIT_OBJECT_0 || r == WAIT_ABANDONED; }
    HWND w = FindWindowW(CLASS, nullptr);
    if (mine && !w) return false;   // a window without the mutex: that one did not wait for the end of one before it, see below
    if (barred && !w && (only = CreateMutexW(nullptr, FALSE, RUNNING))) barred = false;   // that one has gone. Without the mutex a third start would open a second window
    if (!w || !IsWindowVisible(w)) continue;
    DWORD pid = 0; DWORD_PTR ok = 0;
    GetWindowThreadProcessId(w, &pid); AllowSetForegroundWindow(pid);
    COPYDATASTRUCT c = { OPEN_FILE, (DWORD)(toOpen.size() * sizeof(wchar_t)), (void *)toOpen.data() };
    if (SendMessageTimeoutW(w, WM_COPYDATA, 0, (LPARAM)&c, SMTO_ABORTIFHUNG, 5000, &ok) && ok) return true;
  }
  HWND w = only || barred ? FindWindowW(CLASS, nullptr) : nullptr;
  if (!w || GetWindowLongPtrW(w, GWLP_USERDATA)) return false;   // it hangs somewhere at its end: nobody can draw in it any more
  MessageBoxW(nullptr, L"Verdant Studio is open already, but it does not answer at the moment. A network folder or a USB drive may be slow.\n\nWait a little. If it stays like this, close its window with the X in the corner and start it again: your designs are kept.",
      NAME, MB_OK | MB_ICONWARNING | MB_SETFOREGROUND);
  return true;
}

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE, PWSTR, int) {
  SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_SYSTEM32);   // first of all: no libraries from the folder of the .exe, which is often Downloads
  SetErrorMode(SEM_FAILCRITICALERRORS);   // no “There is no disk in the drive” from Windows: reason() has better words
  SetProcessShutdownParameters(0x281, 0);   // when Windows shuts down it asks this program before the processes of the engine (0x280)
  SetCurrentProcessExplicitAppUserModelID(L"GergelyMotolai.VerdantStudio");   // its own button in the taskbar, also when it is pinned there
  SetEnvironmentVariableW(L"WEBVIEW2_DEFAULT_BACKGROUND_COLOR", L"FF1C1D1B");   // DARK. Set only later, the engine can flash white first
  /* What the page keeps goes to the disk after a second and not after a minute, so a crash or a power cut takes less with it. And no search for a proxy: the page needs none, and the search may hold up the
   * start in some networks (a precaution; not proven for a page that the program answers itself). The engine leaves out what it does not know */
  wchar_t more[4096]; DWORD n = GetEnvironmentVariableW(ARGUMENTS, more, 4096);
  SetEnvironmentVariableW(ARGUMENTS, ((n && n < 4096 ? std::wstring(more) + L" " : L"") + L"--enable-aggressive-domstorage-flushing --no-proxy-server").c_str());

  int count = 0; HANDLE only;
  wchar_t **a = CommandLineToArgvW(GetCommandLineW(), &count), full[32768];
  for (int i = 1; a && i < count; i++) if (*a[i] && GetFullPathNameW(a[i], 32768, full, nullptr)) toOpen += (toOpen.empty() ? L"" : L"|") + std::wstring(full);
  LocalFree(a);
  if (second(only)) return 0;

  if (FAILED(OleInitialize(nullptr))) return 1;
  INITCOMMONCONTROLSEX ic = { sizeof ic, ICC_STANDARD_CLASSES }; InitCommonControlsEx(&ic);
  if (asAdministrator()) {
    if (only) { ReleaseMutex(only); CloseHandle(only); }   // a normal start does not wait for the answer
    if (ask(L"Please start Verdant Studio without administrator rights", L"It was started as administrator. Opening files may not work then, and your designs may seem to be missing.\n\nClose it, and start it again with a normal double-click.",
        { L"Close", L"Go on" }, true) != 2 || second(only)) return 0;
  }
  wchar_t *local = nullptr;
  if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, KF_FLAG_CREATE, nullptr, &local))) { store = std::wstring(local) + L"\\" + FOLDER; fresh = CreateDirectoryW(store.c_str(), nullptr); }
  CoTaskMemFree(local); readChosen();
  DWORD profile = 0; auto kind = fromWindows<BOOL (WINAPI *)(DWORD *)>(L"userenv.dll", "GetProfileType");
  forgetful = kind && kind(&profile) && (profile & 15); wipes = profile & 5;   // PT_TEMPORARY, PT_ROAMING, PT_MANDATORY, PT_ROAMING_PREEXISTING: a guest or a computer room. The first and the third are thrown away for certain
  DWORD drops = 0, size = sizeof drops;   // “Delete cached copies of roaming profiles”: Documents then go to the server, but this folder of the program does not
  if (!wipes && profile & 10 && !RegGetValueW(HKEY_LOCAL_MACHINE, L"Software\\Policies\\Microsoft\\Windows\\System", L"DeleteRoamingCache", RRF_RT_REG_DWORD, nullptr, &drops, &size) && drops) wipes = roams = true;
  locked = note(L"Verdant Studio %ls", VERSION);
  if (locked == ERROR_SHARING_VIOLATION || ::full(locked)) locked = 0;   // a virus scanner has the log for a moment, or there is no room: the folder itself is open to the program

  WNDCLASSEXW c = {};
  c.cbSize = sizeof c; c.style = CS_HREDRAW | CS_VREDRAW; c.lpfnWndProc = proc; c.hInstance = inst; c.lpszClassName = CLASS;
  c.hCursor = LoadCursorW(nullptr, IDC_ARROW); c.hIcon = LoadIconW(inst, MAKEINTRESOURCEW(ICON));
  RegisterClassExW(&c);
  RECT area; SystemParametersInfoW(SPI_GETWORKAREA, 0, &area, 0);
  int W = (area.right - area.left) * 4 / 5, H = (area.bottom - area.top) * 4 / 5;
  if (!CreateWindowExW(0, CLASS, NAME, WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN, area.left + W / 8, area.top + H / 8, W, H, nullptr, nullptr, inst, nullptr)) return 1;
  ChangeWindowMessageFilterEx(win, WM_COPYDATA, MSGFLT_ALLOW, nullptr);   // a second start reaches it also when it runs as administrator
  RegisterSuspendResumeNotification(win, DEVICE_NOTIFY_WINDOW_HANDLE);    // newer laptops say only to those who ask that they go to sleep (WM_POWERBROADCAST)
  dark(); icons(); place(); UpdateWindow(win);
  begin();

  MSG m;
  while (GetMessageW(&m, nullptr, 0, 0) > 0) { TranslateMessage(&m); DispatchMessageW(&m); }
  web.reset(); ctl.reset(); env.reset();
  OleUninitialize();
  if (only) CloseHandle(only);
  return 0;
}
