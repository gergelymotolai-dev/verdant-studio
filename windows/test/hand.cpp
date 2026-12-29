/* The hand of the tester under Wine: looks at the windows of VerdantStudio.exe, fills in its dialogs and presses their buttons (used by run.js).
 *
 *     hand.exe look                    every visible window of the program: class | enabled | left top right bottom | state | title | the texts in it
 *     hand.exe name TEXT               writes TEXT into the file name field of the Save window and presses Save
 *     hand.exe field                   the text that is in this field
 *     hand.exe press TEXT              presses the button TEXT in the dialog that is in front
 *     hand.exe cancel                  closes the dialog that is in front
 *     hand.exe post MESSAGE WP LP      posts a window message to the main window (send: waits for the answer and prints it)
 *     hand.exe scale DPI L T R B       tells the main window that its screen has another scaling now, and the place Windows proposes for it
 *     hand.exe move L T R B            puts the main window there, whatever it says
 *     hand.exe watch MS                waits so long for a dialog and prints its title; nothing when none comes, not even for a moment
 *     hand.exe plain PROGRAM ...       starts a program as an ordinary user (Wine makes everybody an administrator), waits for its end and hands on its exit code
 *     hand.exe small PROGRAM ...       the same, from a shortcut that is set to “Run: minimized”
 *     hand.exe kill                    ends the program from one moment to the next, as the Task Manager does
 *     hand.exe enable 0                switches the main window off, as the Open window of the engine does (1: on again)
 *     hand.exe lock FILE MS [alone]    has the file open for this time, as Acrobat or Excel do (alone: nobody else can even read it)
 *     hand.exe opened ARGUMENTS...     stands in for the web browser: writes its arguments to C:\opened.txt */
#include <windows.h>
#include <stdio.h>
#include <string>
#include <vector>

static std::vector<HWND> all;
static BOOL CALLBACK one(HWND w, LPARAM) {
  wchar_t c[80]; GetClassNameW(w, c, 80);
  if (IsWindowVisible(w) && (!wcscmp(c, L"VerdantStudioWindow") || !wcscmp(c, L"#32770") || !wcscmp(c, L"#32768"))) all.push_back(w);   // #32768: a menu
  return TRUE;
}
static std::string u8(const wchar_t *w) { char t[8000]; WideCharToMultiByte(CP_UTF8, 0, w, -1, t, sizeof t, nullptr, nullptr); for (char *p = t; *p; p++) if (*p == '\n' || *p == '\r') *p = ' '; return t; }
static std::string textOf(HWND w) { wchar_t t[4000] = L""; SendMessageTimeoutW(w, WM_GETTEXT, 4000, (LPARAM)t, SMTO_ABORTIFHUNG, 2000, nullptr); return u8(t); }
static BOOL CALLBACK texts(HWND w, LPARAM l) { std::string s = textOf(w); if (!s.empty() && IsWindowVisible(w)) *(std::string *)l += " | " + s; return TRUE; }
static HWND dialog() { for (HWND w : all) { wchar_t c[80]; GetClassNameW(w, c, 80); if (!wcscmp(c, L"#32770")) return w; } return nullptr; }
static HWND found; static const wchar_t *wanted;
static BOOL CALLBACK button(HWND w, LPARAM) { wchar_t c[80], t[400]; GetClassNameW(w, c, 80); GetWindowTextW(w, t, 400); if (!wcsicmp(c, L"Button") && !wcscmp(t, wanted)) { found = w; return FALSE; } return TRUE; }
static BOOL CALLBACK edit(HWND w, LPARAM) { wchar_t c[80]; int id = GetDlgCtrlID(w); GetClassNameW(w, c, 80); if (!wcsicmp(c, L"Edit") && IsWindowVisible(w) && (id == 0x480 || GetDlgCtrlID(GetParent(w)) == 0x47C || GetDlgCtrlID(GetParent(GetParent(w))) == 0x47C)) { found = w; return FALSE; } return TRUE; }

int wmain(int n, wchar_t **a) {
  std::wstring k = n > 1 ? a[1] : L"look";
  if (k == L"opened") { FILE *f = _wfopen(L"C:\\opened.txt", L"ab"); for (int i = 2; i < n; i++) fprintf(f, "%s\n", u8(a[i]).c_str()); fclose(f); return 0; }
  if (k == L"plain" || k == L"small") {
    HANDLE t, p; TOKEN_LINKED_TOKEN l = {}; DWORD r = 0;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_ALL_ACCESS, &t) || !GetTokenInformation(t, TokenLinkedToken, &l, sizeof l, &r) || !DuplicateTokenEx(l.LinkedToken, TOKEN_ALL_ACCESS, nullptr, SecurityImpersonation, TokenPrimary, &p)) return 90;
    std::wstring c; for (int i = 2; i < n; i++) c += std::wstring(i > 2 ? L" \"" : L"\"") + a[i] + L"\"";
    STARTUPINFOW s = { sizeof s }; PROCESS_INFORMATION q;
    if (k == L"small") { s.dwFlags = STARTF_USESHOWWINDOW; s.wShowWindow = SW_SHOWMINNOACTIVE; }
    if (!CreateProcessAsUserW(p, nullptr, &c[0], nullptr, nullptr, FALSE, 0, nullptr, nullptr, &s, &q)) return 91;
    WaitForSingleObject(q.hProcess, INFINITE); GetExitCodeProcess(q.hProcess, &r); return r;
  }
  if (k == L"lock") { HANDLE h = CreateFileW(a[2], GENERIC_READ, n > 4 ? 0 : FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr); if (h == INVALID_HANDLE_VALUE) return 1; printf("locked\n"); fflush(stdout); Sleep(_wtoi(a[3])); return 0; }
  if (k == L"kill") { DWORD id = 0; GetWindowThreadProcessId(FindWindowW(L"VerdantStudioWindow", nullptr), &id); return !id || !TerminateProcess(OpenProcess(PROCESS_TERMINATE, FALSE, id), 9); }
  if (k == L"enable") { HWND w = FindWindowW(L"VerdantStudioWindow", nullptr); return !w || (EnableWindow(w, a[2][0] == '1'), 0); }
  if (k == L"watch") { for (ULONGLONG end = GetTickCount64() + _wtoi(a[2]); GetTickCount64() < end; Sleep(15)) { all.clear(); EnumWindows(one, 0); if (HWND d = dialog()) { printf("%s\n", textOf(d).c_str()); return 0; } } return 0; }
  if (k == L"move") return !SetWindowPos(FindWindowW(L"VerdantStudioWindow", nullptr), nullptr, _wtoi(a[2]), _wtoi(a[3]), _wtoi(a[4]) - _wtoi(a[2]), _wtoi(a[5]) - _wtoi(a[3]), SWP_NOZORDER | SWP_NOACTIVATE);
  EnumWindows(one, 0);
  if (k == L"look") {
    for (HWND w : all) {
      wchar_t c[80]; RECT r; std::string s; GetClassNameW(w, c, 80); GetWindowRect(w, &r); EnumChildWindows(w, texts, (LPARAM)&s);
      printf("%s | %s | %ld %ld %ld %ld | %s | %s%s\n", u8(c).c_str(), IsWindowEnabled(w) ? "on" : "off", r.left, r.top, r.right, r.bottom, IsZoomed(w) ? "max" : IsIconic(w) ? "min" : "normal", textOf(w).c_str(), s.c_str());
    }
    return 0;
  }
  if (k == L"post" || k == L"send") {
    HWND w = FindWindowW(L"VerdantStudioWindow", nullptr);
    if (!w || n < 5) return 2;
    UINT m = wcstoul(a[2], nullptr, 0); WPARAM wp = wcstoull(a[3], nullptr, 0); LPARAM lp = (LPARAM)wcstoull(a[4], nullptr, 0);
    if (k == L"post") return !PostMessageW(w, m, wp, lp);
    printf("%lld\n", (long long)SendMessageW(w, m, wp, lp)); return 0;
  }
  if (k == L"scale") {   // the message carries an address, so the place has to lie in the memory of the program
    HWND w = FindWindowW(L"VerdantStudioWindow", nullptr); DWORD id = 0; RECT r = { _wtoi(a[3]), _wtoi(a[4]), _wtoi(a[5]), _wtoi(a[6]) };
    GetWindowThreadProcessId(w, &id); HANDLE p = OpenProcess(PROCESS_VM_OPERATION | PROCESS_VM_WRITE, FALSE, id); void *at = VirtualAllocEx(p, nullptr, sizeof r, MEM_COMMIT, PAGE_READWRITE);
    if (!at || !WriteProcessMemory(p, at, &r, sizeof r, nullptr)) return 6;
    SendMessageW(w, WM_DPICHANGED, MAKEWPARAM(_wtoi(a[2]), _wtoi(a[2])), (LPARAM)at); return 0;
  }
  HWND d = dialog();
  if (!d) return 3;
  if (k == L"cancel") return !PostMessageW(d, WM_CLOSE, 0, 0);
  if (k == L"press") { wanted = a[2]; EnumChildWindows(d, button, 0); return found ? !PostMessageW(found, BM_CLICK, 0, 0) : 4; }
  EnumChildWindows(d, edit, 0);
  if (!found) return 5;
  if (k == L"field") { printf("%s\n", textOf(found).c_str()); return 0; }
  if (k == L"name") { SendMessageW(found, WM_SETTEXT, 0, (LPARAM)a[2]); Sleep(100); return !PostMessageW(d, WM_COMMAND, IDOK, 0); }
  return 1;
}
