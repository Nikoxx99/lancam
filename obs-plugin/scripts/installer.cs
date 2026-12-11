using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

[assembly: AssemblyTitle("LanCam for OBS Studio")]
[assembly: AssemblyProduct("LanCam")]

public static class Installer
{
    static readonly Assembly Package = typeof(Installer).Assembly;
    static bool Spanish;
    const string Folder = @"obs-studio\plugins\lancam";
    const int IdCancel = 2, IdAction = 100, IdLanguage = 101;
    sealed class InstallerBusyException : IOException { }

    // Windows localizes the standard TaskDialog buttons independently of our text.
    // Use explicit labels for the entire dialog, including Retry and Cancel.
    [StructLayout(LayoutKind.Sequential, Pack = 1, CharSet = CharSet.Unicode)]
    struct Button
    {
        public int Id;
        public string Label;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1, CharSet = CharSet.Unicode)]
    struct DialogConfig
    {
        public int Size;
        public IntPtr Owner, Instance;
        public int Flags, CommonButtons;
        public string Title;
        public IntPtr Icon;
        public string Heading, Message;
        public int ButtonCount;
        public IntPtr Buttons;
        public int DefaultButton, RadioCount;
        public IntPtr RadioButtons;
        public int DefaultRadio;
        public IntPtr Verification, Expanded, ExpandLabel, CollapseLabel;
        public IntPtr FooterIcon, Footer, Callback, CallbackData;
        public int Width;
    }

    [DllImport("comctl32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, PreserveSig = false)]
    static extern void TaskDialogIndirect(ref DialogConfig config, out int result,
        IntPtr radio, IntPtr verification);

    static int Dialog(string heading, string message, string action = null, bool language = false)
    {
        var buttons = new List<Button>();
        if (language)
            buttons.Add(new Button { Id = IdLanguage, Label = Spanish ? "English" : "Español" });
        if (action != null)
            buttons.Add(new Button { Id = IdAction, Label = action });
        buttons.Add(new Button { Id = IdCancel, Label = action == null
            ? (Spanish ? "Cerrar" : "Close") : (Spanish ? "Cancelar" : "Cancel") });

        int stride = Marshal.SizeOf(typeof(Button));
        var config = new DialogConfig {
            Size = Marshal.SizeOf(typeof(DialogConfig)),
            Instance = Marshal.GetHINSTANCE(Package.ManifestModule),
            Title = Spanish ? "LanCam para OBS" : "LanCam for OBS",
            Icon = new IntPtr(32512), // .NET Framework csc /win32icon resource ID
            Heading = heading, Message = message,
            DefaultButton = action == null ? IdCancel : IdAction,
            Buttons = Marshal.AllocHGlobal(stride * buttons.Count)
        };
        try
        {
            foreach (Button button in buttons)
            {
                Marshal.StructureToPtr(button, config.Buttons + stride * config.ButtonCount, false);
                config.ButtonCount++;
            }
            int result;
            TaskDialogIndirect(ref config, out result, IntPtr.Zero, IntPtr.Zero);
            return result;
        }
        finally
        {
            for (int i = 0; i < config.ButtonCount; i++)
                Marshal.DestroyStructure(config.Buttons + stride * i, typeof(Button));
            Marshal.FreeHGlobal(config.Buttons);
        }
    }

    [STAThread]
    static int Main()
    {
        var root = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        var target = Path.Combine(root, Folder);
        var version = Package.GetName().Version.ToString(3);
        bool update = File.Exists(Path.Combine(target, "lancam.dll"));
        while (true)
        {
            string action = Spanish ? (update ? "Actualizar" : "Instalar") : (update ? "Update" : "Install");
            int choice = Dialog(action + " LanCam " + version, Spanish
                ? "Usa tu iPhone como cámara y micrófono en OBS Studio 32 o posterior."
                : "Use your iPhone as a camera and microphone in OBS Studio 32 or later.",
                action, true);
            if (choice == IdAction) break;
            if (choice != IdLanguage) return 2;
            Spanish = !Spanish;
        }

        while (Process.GetProcessesByName("obs64").Length != 0)
        {
            if (Dialog(Spanish ? "Cierra OBS para continuar" : "Close OBS to continue",
                Spanish ? "Cuando termines la transmisión, cierra OBS y pulsa Reintentar."
                        : "When your stream ends, close OBS and select Retry.",
                Spanish ? "Reintentar" : "Retry") != IdAction) return 2;
        }

        try
        {
            Install(root);
        }
        catch (InstallerBusyException)
        {
            Dialog(Spanish ? "Ya hay otra instalación en curso" : "Another installation is in progress",
                Spanish ? "Espera a que termine y vuelve a abrir el instalador."
                        : "Wait for it to finish, then reopen the installer.");
            return 1;
        }
        catch (Exception e)
        {
            // Windows exception messages follow the OS language, not the selected language.
            int code = e.HResult & 0xffff;
            bool locked = code == 32 || code == 33; // sharing or lock violation
            Dialog(Spanish ? "No se pudo instalar LanCam" : "LanCam could not be installed",
                (locked
                    ? (Spanish ? "Otro programa está usando el plugin. Ciérralo y vuelve a intentarlo."
                               : "Another program is using the plugin. Close it and try again.")
                    : (Spanish ? "Revisa los permisos de esta carpeta y vuelve a intentarlo."
                               : "Check the permissions on this folder and try again.") + "\n" + target)
                + "\n\nError 0x" + e.HResult.ToString("X8"));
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
            if (!mutex.WaitOne(0)) throw new InstallerBusyException();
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
