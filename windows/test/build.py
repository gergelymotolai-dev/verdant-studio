"""Builds what run.js needs: python3 windows/test/build.py FOLDER writes the stand-in engine (engine.cpp), the hand (hand.cpp) and the guest (guest.cpp) there."""
import pathlib, re, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / "scripts"))
import build_exe as b

HERE = pathlib.Path(__file__).resolve().parent
LEAVES = ("ICoreWebView2_4 ICoreWebView2Controller4 ICoreWebView2Environment5 ICoreWebView2Settings8 ICoreWebView2WebResourceRequest ICoreWebView2WebResourceResponse ICoreWebView2WebResourceRequestedEventArgs "
          "ICoreWebView2WebMessageReceivedEventArgs2 ICoreWebView2ObjectCollectionView ICoreWebView2File ICoreWebView2NavigationStartingEventArgs ICoreWebView2NavigationCompletedEventArgs ICoreWebView2NewWindowRequestedEventArgs "
          "ICoreWebView2PermissionRequestedEventArgs ICoreWebView2ProcessFailedEventArgs2 ICoreWebView2AcceleratorKeyPressedEventArgs ICoreWebView2BrowserProcessExitedEventArgs").split()


def stubs(text):
    """every method of an interface and of those it is built on, in the order of Microsoft's header, answering “not there”"""
    known = {m[1]: (m[2], re.findall(r"virtual (?:/\*.*?\*/ )?HRESULT STDMETHODCALLTYPE (\w+)\(\s*(.*?)\) = 0;", m[3], re.S))
             for m in re.finditer(r'MIDL_INTERFACE\("[0-9A-Fa-f-]+"\)\s+(\w+) : public (\w+)\s*\{\s*public:(.*?)\n    \};', text, re.S)}
    out = ["HRESULT todo(const char *what);"]
    for leaf in LEAVES:
        chain, k = [], leaf
        while k != "IUnknown":
            chain.append(k); k = known[k][0]
        out.append(f"struct Stub_{leaf} : {leaf} {{\n  static bool knows(REFIID i) {{ return {' || '.join(f'IsEqualIID(i, IID_{k})' for k in chain)}; }}")
        for k in reversed(chain):
            out += [f"  HRESULT STDMETHODCALLTYPE {name}({args if args.strip() != 'void' else ''}) override {{ return todo(\"{k}::{name}\"); }}" for name, args in known[k][1]]
        out.append("};")
    return "\n".join(out) + "\n"


def build(folder):
    b.header()
    out = pathlib.Path(folder).resolve(); out.mkdir(parents=True, exist_ok=True)
    (out / "stubs.h").write_text(stubs((b.WORK / "WebView2.h").read_text(encoding="utf-8")), encoding="utf-8")
    dll = out / "EBWebView" / "x64" / "EmbeddedBrowserWebView.dll"; dll.parent.mkdir(parents=True, exist_ok=True)   # where the real one lies in its folder
    cxx = b.tool("x86_64-w64-mingw32-g++-win32", "x86_64-w64-mingw32-g++")
    b.run(cxx, "-std=c++17", "-O1", "-w", "-shared", "-static", "-I", out, "-isystem", b.WORK, "test/engine.cpp", "-o", dll, "-lws2_32", "-lole32", "-lshlwapi", "-lgdi32", "-luuid")
    b.run(cxx, "-std=c++17", "-O1", "-w", "-static", "-municode", "test/hand.cpp", "-o", out / "hand.exe", "-luser32", "-ladvapi32")
    b.run(cxx, "-O1", "-w", "-shared", "-static", "test/guest.cpp", "-o", out / "guest.dll")
    b.build(out / "VerdantStudio.exe")   # the program once more: run.js looks whether the one in dist/ belongs to these sources
    return out


if __name__ == "__main__":
    print("wrote", build(sys.argv[1]))
