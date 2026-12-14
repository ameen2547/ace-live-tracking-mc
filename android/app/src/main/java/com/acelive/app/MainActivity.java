package com.acelive.app;
import android.app.Activity; import android.content.Intent; import android.net.Uri; import android.os.Bundle; import android.webkit.*; import android.graphics.Color;
public class MainActivity extends Activity {
  private static final String APP_URL = "https://script.google.com/macros/s/AKfycbyQDAZb0AulFSiP5ooRXBO2bTYDkfiJxF7wUKSQ4AGNeWmcP02vaqFdrH-vHzp4idCMBg/exec";
  private WebView w;
  /* acelive://open?page=<id>&from=<name> -> web app URL with the same page/from (validated). */
  static String linkTarget(Intent i) {
    Uri u = i == null ? null : i.getData();
    if (u == null || !"acelive".equals(u.getScheme())) return null;
    String page = u.getQueryParameter("page"), from = u.getQueryParameter("from");
    if (page == null || !page.matches("[A-Za-z]{2,30}")) return APP_URL;
    String url = APP_URL + "?page=" + Uri.encode(page);
    if (from != null && from.length() > 0) url += "&from=" + Uri.encode(from.length() > 60 ? from.substring(0, 60) : from);
    return url;
  }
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
    String link = linkTarget(getIntent());
    if (link != null) w.loadUrl(link); else if (b != null) w.restoreState(b); else w.loadUrl(APP_URL);
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); String link = linkTarget(i); if (link != null) w.loadUrl(link); }
  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); w.saveState(o); }
  @Override public void onBackPressed() { if (w.canGoBack()) w.goBack(); else super.onBackPressed(); }
}
