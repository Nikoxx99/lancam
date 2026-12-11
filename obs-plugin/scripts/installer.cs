using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

[assembly: AssemblyTitle("LanCam for OBS Studio")]
[assembly: AssemblyProduct("LanCam")]

public static class Installer
{
    static readonly Assembly Package = typeof(Installer).Assembly;
    static readonly bool Spanish = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "es";
    const string Folder = @"obs-studio\plugins\lancam";
    const int Ok = 1, Cancel = 8, YesNo = 6, Retry = 16, IdYes = 6, IdRetry = 4;

    [DllImport("comctl32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, PreserveSig = false)]
    static extern void TaskDialog(IntPtr owner, IntPtr instance, string title, string heading,
        string message, int buttons, IntPtr icon, out int result);

    static int Dialog(string heading, string message, int buttons = Ok)
    {
        int result;
        // The .NET Framework compiler assigns resource ID 32512 to /win32icon.
        TaskDialog(IntPtr.Zero, Marshal.GetHINSTANCE(Package.ManifestModule),
            Spanish ? "LanCam para OBS" : "LanCam for OBS",
            heading, message, buttons, new IntPtr(32512), out result);
        return result;
    }

    [STAThread]
    static int Main()
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        var target = Path.Combine(root, Folder);
        var version = Package.GetName().Version.ToString(3);
        bool update = File.Exists(Path.Combine(target, "lancam.dll"));
        string prompt = Spanish
            ? (update ? "¿Actualizar LanCam a la versión {0}?" : "¿Instalar LanCam {0} para OBS?")
            : (update ? "Update LanCam to version {0}?" : "Install LanCam {0} for OBS?");
        if (Dialog(String.Format(prompt, version), Spanish
            ? "Usa tu iPhone como cámara y micrófono en OBS Studio 32 o posterior."
            : "Use your iPhone as a camera and microphone in OBS Studio 32 or later.",
            YesNo) != IdYes) return 2;

        while (Process.GetProcessesByName("obs64").Length != 0)
        {
            if (Dialog(Spanish ? "Cierra OBS para continuar" : "Close OBS to continue",
                Spanish ? "Cuando termines la transmisión, cierra OBS y pulsa Reintentar."
                        : "When your stream ends, close OBS and select Retry.",
                Retry | Cancel) != IdRetry) return 2;
        }

        try
        {
            Install(root);
        }
        catch (Exception e)
        {
            Dialog(Spanish ? "No se pudo instalar LanCam" : "LanCam could not be installed",
                (Spanish ? "Cierra OBS y revisa los permisos de la carpeta antes de volver a intentarlo."
                         : "Close OBS and check the folder permissions before trying again.")
                + "\n\n" + e.Message);
            return 1;
        }
        Dialog(Spanish ? "LanCam está listo" : "LanCam is ready",
            Spanish ? "Abre OBS y elige Fuentes > + > iPhone (LanCam)."
                    : "Open OBS and select Sources > + > iPhone (LanCam).");
        return 0;
    }

    // Only the test harness supplies a different root. The EXE takes no path arguments.
    public static void Install(string root)
    {
        if (!Path.IsPathRooted(root)) throw new IOException("ProgramData");
        using (var mutex = new Mutex(false, @"Local\LanCam.OBS.Installer"))
        {
            if (!mutex.WaitOne(0)) throw new IOException(Spanish
                ? "Ya hay otra instalación en curso." : "Another installation is in progress.");
            try
            {
                var target = EnsureFolder(root, Folder);
                var locale = EnsureFolder(target, @"data\locale");
                var undo = new Stack<Action>();
                var backups = new List<string>();
                try
                {
                    foreach (string name in Package.GetManifestResourceNames())
                        if (name.EndsWith(".ini", StringComparison.OrdinalIgnoreCase))
                            WriteResource(locale, name, undo, backups);
                    // Publish the DLL last. A sharing violation must roll back the locales too.
                    WriteResource(target, "lancam.dll", undo, backups);
                }
                catch
                {
                    while (undo.Count > 0) undo.Pop()();
                    throw;
                }
                foreach (string backup in backups) File.Delete(backup);
            }
            finally { mutex.ReleaseMutex(); }
        }
    }

    static string EnsureFolder(string path, string relative)
    {
        foreach (string part in relative.Split('\\'))
        {
            path = Path.Combine(path, part);
            if ((Directory.CreateDirectory(path).Attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException(path);
        }
        return path;
    }

    static void WriteResource(string folder, string name, Stack<Action> undo, List<string> backups)
    {
        string file = Path.Combine(folder, name);
        string temp = file + "." + Guid.NewGuid().ToString("N");
        string backup = temp + ".bak";
        try
        {
            using (var input = Package.GetManifestResourceStream(name))
            using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                input.CopyTo(output);
            if (File.Exists(file))
            {
                if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                    throw new IOException(file);
                File.Replace(temp, file, backup);
                backups.Add(backup);
                undo.Push(() => File.Replace(backup, file, null));
            }
            else
            {
                File.Move(temp, file);
                undo.Push(() => File.Delete(file));
            }
        }
        finally { File.Delete(temp); }
    }
}
