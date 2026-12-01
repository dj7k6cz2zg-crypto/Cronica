package br.cronica.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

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

    private WebView web;
    private ValueCallback<Uri[]> pendingFiles;
    private String pendingBackup;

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

        if (state != null) web.restoreState(state); else web.loadUrl(APP_URL);
    }

    /** Ponte usada pelo app para salvar o backup JSON num arquivo escolhido pela pessoa. */
    private class Bridge {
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
