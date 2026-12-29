/* Takes the place of Windows' userenv.dll in one test of run.js: the user is a guest, whose files are thrown away at the end of the day, or with GUEST_KIND=2 one whose files come from a server. */
#include <windows.h>
extern "C" __declspec(dllexport) BOOL WINAPI GetProfileType(DWORD *kind) { char t[4]; *kind = GetEnvironmentVariableA("GUEST_KIND", t, 4) ? t[0] - '0' : 1; return TRUE; }   // PT_TEMPORARY 1, PT_ROAMING 2
