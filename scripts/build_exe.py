"""Build dist/VerdantStudio.exe: the finished page (dist/verdant-studio.html) as a program for 64-bit Windows 10 and 11.

    python3 scripts/build_exe.py

Run it after scripts/build.py, so that both files hold the same page. It works on Linux with the mingw-w64 compiler
(Debian and Ubuntu: apt-get install g++-mingw-w64-x86-64-win32). Microsoft's description of the engine, WebView2.h, comes
from nuget.org at the first run and stays in windows/work/. The same source, compiler and page give the same file, byte for byte.
"""
import hashlib, io, os, pathlib, re, shutil, struct, subprocess, sys, urllib.request, zipfile

VERSION = "1.0.1"
SDK = "1.0.2045.28"   # any newer one works as well; what the program uses has not changed since
SDK_URL = f"https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{SDK}/microsoft.web.webview2.{SDK}.nupkg"
HEADER_SHA = "c9d565d677e2464ff437eea64134275172036b7f6f1661cb0a32f149916a458d"

ROOT = pathlib.Path(__file__).resolve().parent.parent
WIN, WORK, DIST = ROOT / "windows", ROOT / "windows" / "work", ROOT / "dist"
PAGE, EXE = DIST / "verdant-studio.html", DIST / "VerdantStudio.exe"
KNOWN = {f"{n}.dll" for n in "kernel32 user32 gdi32 advapi32 shell32 ole32 oleaut32 comdlg32 shlwapi shcore combase rpcrt4 msvcrt comctl32".split()}


def tool(*names):
    for n in names:
        if shutil.which(n):
            return n
    sys.exit(f"{names[0]} is missing. On Debian or Ubuntu: apt-get install g++-mingw-w64-x86-64-win32")


def header():
    h = WORK / "WebView2.h"
    if not h.exists():
        WORK.mkdir(exist_ok=True)
        print(f"fetching {SDK_URL}")
        with urllib.request.urlopen(SDK_URL, timeout=120) as r:
            z = zipfile.ZipFile(io.BytesIO(r.read()))
        h.write_bytes(z.read("build/native/include/WebView2.h"))
        (WORK / "EventToken.h").write_text("#include <eventtoken.h>\n")   # mingw-w64 writes the name of this one in small letters
    if hashlib.sha256(h.read_bytes()).hexdigest() != HEADER_SHA:
        sys.exit(f"{h} is not the file this program was written with. Move it away and run this again.")


def run(*cmd):
    subprocess.run([str(c) for c in cmd], check=True, cwd=WIN, env={**os.environ, "SOURCE_DATE_EPOCH": "0", "LC_ALL": "C"})


def build(out=EXE, flags=()):
    header()
    if not PAGE.exists():
        sys.exit("dist/verdant-studio.html is missing: run scripts/build.py first")
    cxx, rc = tool("x86_64-w64-mingw32-g++-win32", "x86_64-w64-mingw32-g++"), tool("x86_64-w64-mingw32-windres")
    res = (WORK if out == EXE else out.parent) / "app.o"   # several test runs can build at the same time
    quads = ",".join(VERSION.split(".") + ["0"])
    # windres hands the values on through a shell of its own, hence the backslashes
    run(rc, "-I", ".", f"-DVERSION_NUMBERS={quads}", f'-DVERSION_TEXT=\\"{VERSION}\\"', f'-DPAGE=\\"{os.path.relpath(PAGE, WIN)}\\"', "app.rc", "-O", "coff", "-o", res)
    run(cxx, "-std=c++17", "-O2", "-Wall", "-Wextra", "-municode", "-mwindows", "-static", "-fno-exceptions", "-fno-rtti", "-ffunction-sections", "-fdata-sections",
        "-isystem", WORK, f'-DVERSION_TEXT=L"{VERSION}"', *flags, "main.cpp", res, "-o", out,
        "-Wl,--gc-sections,--no-insert-timestamp,--dynamicbase,--high-entropy-va,--nxcompat,--tsaware,--major-subsystem-version=6,--minor-subsystem-version=0,--major-os-version=6,--minor-os-version=0", "-s",
        "-lcomctl32", "-lole32", "-lshell32", "-lshlwapi", "-luuid", "-ladvapi32", "-lgdi32")
    finish(out)
    return out


def finish(exe):
    """Tells Windows to load the whole program at the start when it runs from a USB drive or the network, so it goes on when that is pulled out. Then the checksum in the head of the file has to be made anew"""
    d = bytearray(exe.read_bytes())
    pe = struct.unpack_from("<I", d, 0x3C)[0]
    struct.pack_into("<H", d, pe + 22, struct.unpack_from("<H", d, pe + 22)[0] | 0x0C00)   # IMAGE_FILE_REMOVABLE_RUN_FROM_SWAP, IMAGE_FILE_NET_RUN_FROM_SWAP
    struct.pack_into("<I", d, pe + 88, 0)
    total = sum(struct.unpack(f"<{(len(d) + 1) // 2}H", bytes(d) + b"\0" * (len(d) % 2)))
    while total >> 16:
        total = (total & 0xFFFF) + (total >> 16)
    struct.pack_into("<I", d, pe + 88, total + len(d))
    exe.write_bytes(d)
    # Only libraries that Windows always takes from its own folder. Any other name could be a file that lies beside the .exe in Downloads
    used = {n.lower() for n in re.findall(r"DLL Name: (\S+)", subprocess.run([tool("x86_64-w64-mingw32-objdump"), "-p", str(exe)], check=True, capture_output=True, text=True).stdout)}
    if used - KNOWN:
        sys.exit(f"the program must not need {', '.join(sorted(used - KNOWN))}")


if __name__ == "__main__":
    build()
    data = EXE.read_bytes()
    assert PAGE.read_bytes() in data, "the page is not in the program as it is"
    print(f"wrote {EXE} ({len(data):,} bytes, version {VERSION})")
