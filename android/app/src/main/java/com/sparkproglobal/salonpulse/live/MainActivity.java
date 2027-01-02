package com.sparkproglobal.salonpulse.live;

import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(SparkPrint.class);
        registerPlugin(SparkWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // Back walks the mockup's own history. On the first screen the app goes to the background instead of closing,
        // so it opens where it was left.
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    WebView webView = getBridge() == null ? null : getBridge().getWebView();
                    if (webView != null && webView.canGoBack()) {
                        webView.goBack();
                    } else {
                        moveTaskToBack(true);
                    }
                }
            }
        );
    }

    /**
     * window.print() does nothing in an Android WebView, so the page asks for this instead. It opens Android's print
     * screen on A4, where the report can also be saved as a PDF.
     */
    @CapacitorPlugin(name = "SparkPrint")
    public static class SparkPrint extends Plugin {

        @PluginMethod
        public void print(PluginCall call) {
            String title = call.getString("title", "Spark Pulse");
            getActivity().runOnUiThread(() -> {
                PrintManager printManager = (PrintManager) getActivity().getSystemService(PRINT_SERVICE);
                PrintAttributes attributes = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
                printManager.print(title, getBridge().getWebView().createPrintDocumentAdapter(title), attributes);
                call.resolve(new JSObject());
            });
        }
    }
}
