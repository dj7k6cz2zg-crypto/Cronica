package br.cronica.app;

import android.annotation.SuppressLint;
import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Crônica para Android: abre o app publicado em tela cheia. O conteúdo vem do
 * site, então toda atualização publicada chega sozinha (e funciona offline
 * depois do primeiro acesso, pelo service worker). Os dados ficam no aparelho.
 */
public class MainActivity extends Activity {
    private static final String APP_URL = "https://dj7k6cz2zg-crypto.github.io/Cronica/";
    private static final String HOST = "dj7k6cz2zg-crypto.github.io";
    private static final int REQ_IMPORT = 1;
    private static final int REQ_EXPORT = 2;
    private static final int REQ_NOTIF = 3;

    private WebView web;
    private ValueCallback<Uri[]> pendingFiles;
    private String pendingBackup;
    private long updateDownload = -1;

    // Quando o download da atualização termina, abre o instalador do Android.
    private final BroadcastReceiver downloadDone = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            long id = i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -2);
            if (id != updateDownload) return;
            DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            Uri apk = dm.getUriForDownloadedFile(id);
            if (apk == null) { Toast.makeText(c, "Falha ao baixar a atualização. Tente de novo.", Toast.LENGTH_LONG).show(); return; }
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(apk, "application/vnd.android.package-archive");
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            try { startActivity(install); } catch (ActivityNotFoundException e) { Toast.makeText(c, "Abra o arquivo baixado para instalar.", Toast.LENGTH_LONG).show(); }
        }
    };

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0B130E);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);   // localStorage: onde ficam missões, registros e XP
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setUserAgentString(s.getUserAgentString() + " CronicaAndroid");

        web.addJavascriptInterface(new Bridge(), "CronicaAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost())) return false; // navegação do próprio app
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException ignored) { }
                return true; // links externos abrem no navegador
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // "Importar backup": abre o seletor de arquivos do Android.
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (pendingFiles != null) pendingFiles.onReceiveValue(null);
                pendingFiles = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { startActivityForResult(Intent.createChooser(i, "Escolha o backup"), REQ_IMPORT); }
                catch (ActivityNotFoundException e) { pendingFiles = null; return false; }
                return true;
            }
        });

        IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(downloadDone, f, Context.RECEIVER_EXPORTED);
        else registerReceiver(downloadDone, f);

        if (state != null) web.restoreState(state); else web.loadUrl(APP_URL);
    }

    @Override
    protected void onDestroy() {
        try { unregisterReceiver(downloadDone); } catch (Exception ignored) { }
        super.onDestroy();
    }

    private void downloadUpdate(String url) {
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(this, "Permita instalar atualizações do Crônica e toque em Atualizar de novo.", Toast.LENGTH_LONG).show();
            try { startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); }
            catch (ActivityNotFoundException ignored) { }
            return;
        }
        File old = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "cronica-update.apk");
        if (old.exists()) old.delete();
        DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url))
            .setTitle("Atualização do Crônica")
            .setMimeType("application/vnd.android.package-archive")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
            .setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, "cronica-update.apk");
        updateDownload = ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
        Toast.makeText(this, "Baixando a atualização…", Toast.LENGTH_SHORT).show();
    }

    /** Ponte usada pelo app para salvar o backup JSON num arquivo escolhido pela pessoa. */
    private class Bridge {
        /** Versão do APK instalado (o app compara com a última publicada). */
        @JavascriptInterface
        public int getVersionCode() {
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                return Build.VERSION.SDK_INT >= 28 ? (int) pi.getLongVersionCode() : pi.versionCode;
            } catch (Exception e) { return 0; }
        }

        /** Baixa o APK novo e abre o instalador. */
        @JavascriptInterface
        public void updateApk(String url) { runOnUiThread(() -> downloadUpdate(url)); }

        /** Lembretes dos próximos dias, calculados pelo app: [{id, at, title, body}]. "[]" desliga. */
        @JavascriptInterface
        public void setReminders(String json) { Reminders.save(MainActivity.this, json == null ? "[]" : json); }

        /** "ok", "ask" (ainda não perguntou) ou "blocked" (a pessoa desligou nos ajustes do Android). */
        @JavascriptInterface
        public String notificationState() {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                return getSharedPreferences(Reminders.PREFS, MODE_PRIVATE).getBoolean("perguntou", false) && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) ? "blocked" : "ask";
            return nm.areNotificationsEnabled() ? "ok" : "blocked";
        }

        /** Pede a permissão de notificação (Android 13+); a resposta volta para o app. */
        @JavascriptInterface
        public void requestNotifications() {
            runOnUiThread(() -> {
                Reminders.channel(MainActivity.this);
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    getSharedPreferences(Reminders.PREFS, MODE_PRIVATE).edit().putBoolean("perguntou", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
                } else notifyApp();
            });
        }

        /** Abre os ajustes de notificação do Crônica no Android. */
        @JavascriptInterface
        public void openNotificationSettings() {
            runOnUiThread(() -> {
                Intent i = Build.VERSION.SDK_INT >= 26
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
                try { startActivity(i); } catch (ActivityNotFoundException ignored) { }
            });
        }

        @JavascriptInterface
        public void saveBackup(String fileName, String json) {
            runOnUiThread(() -> {
                pendingBackup = json;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, fileName);
                try { startActivityForResult(i, REQ_EXPORT); }
                catch (ActivityNotFoundException e) { shareText(json); }
            });
        }
    }

    private void shareText(String text) {
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType("text/plain");
        i.putExtra(Intent.EXTRA_TEXT, text);
        startActivity(Intent.createChooser(i, "Backup do Crônica"));
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_IMPORT && pendingFiles != null) {
            Uri u = (res == RESULT_OK && data != null) ? data.getData() : null;
            pendingFiles.onReceiveValue(u != null ? new Uri[]{u} : null);
            pendingFiles = null;
        } else if (req == REQ_EXPORT && pendingBackup != null) {
            if (res == RESULT_OK && data != null && data.getData() != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    out.write(pendingBackup.getBytes(StandardCharsets.UTF_8));
                    Toast.makeText(this, "Backup salvo.", Toast.LENGTH_SHORT).show();
                } catch (Exception e) {
                    Toast.makeText(this, "Não foi possível salvar o backup.", Toast.LENGTH_LONG).show();
                }
            }
            pendingBackup = null;
        }
    }

    private void notifyApp() {
        web.evaluateJavascript("window.cronicaNotificacoes && window.cronicaNotificacoes()", null);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        super.onRequestPermissionsResult(req, perms, res);
        if (req == REQ_NOTIF) notifyApp();
    }

    // Voltar: fecha o painel aberto no app; sem painel, sai.
    @Override
    public void onBackPressed() {
        web.evaluateJavascript(
            "(function(){var b=document.querySelector('#sheet-root .sheet-x');if(b){b.click();return 1;}return 0;})()",
            r -> { if (!"1".equals(r)) MainActivity.super.onBackPressed(); });
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }
}
