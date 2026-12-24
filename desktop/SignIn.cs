using System;
using Microsoft.Win32;

// Only remove our own exact command. Never take ownership of another install.
sealed class SignIn {
    const string Name = "After Hours";
    readonly string key;
    readonly string command;
    internal SignIn(string executable, string key = @"Software\Microsoft\Windows\CurrentVersion\Run") {
        this.key = key;
        command = "\"" + executable + "\" --startup";
    }

    internal bool Enabled {
        get {
            using (var run = Registry.CurrentUser.OpenSubKey(key)) {
                var value = run == null ? null : run.GetValue(Name);
                if (value == null) return false;
                if (!String.Equals(value as string, command, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidOperationException("Another startup entry uses the name After Hours.");
                return true;
            }
        }
        set {
            if (Enabled == value) return;
            using (var run = Registry.CurrentUser.CreateSubKey(key)) {
                if (value) run.SetValue(Name, command, RegistryValueKind.String);
                else run.DeleteValue(Name, false);
            }
            if (Enabled != value) throw new InvalidOperationException("Windows did not save the sign-in setting.");
        }
    }
}
