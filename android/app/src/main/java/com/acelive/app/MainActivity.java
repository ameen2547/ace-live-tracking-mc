package com.acelive.app;
import android.app.Activity; import android.os.Bundle; import android.webkit.*; import android.graphics.Color;
public class MainActivity extends Activity {
  private WebView w;
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().setStatusBarColor(Color.parseColor("#5b21b6"));
    w = new WebView(this);
    WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setSupportMultipleWindows(false);
    CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
    w.setWebViewClient(new WebViewClient());
    w.setWebChromeClient(new WebChromeClient());
    setContentView(w);
    if (b != null) w.restoreState(b); else w.loadUrl("https://script.google.com/macros/s/AKfycbyQDAZb0AulFSiP5ooRXBO2bTYDkfiJxF7wUKSQ4AGNeWmcP02vaqFdrH-vHzp4idCMBg/exec");
  }
  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); w.saveState(o); }
  @Override public void onBackPressed() { if (w.canGoBack()) w.goBack(); else super.onBackPressed(); }
}
