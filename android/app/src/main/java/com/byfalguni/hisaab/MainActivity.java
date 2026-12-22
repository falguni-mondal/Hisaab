package com.byfalguni.hisaab;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.EdgeToEdge;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {

    private static final int HARDWARE_PERMISSION_REQUEST_CODE = 4401;
    private PermissionRequest pendingWebPermissionRequest = null;
    private WebView activePrintWebView = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.addJavascriptInterface(new AndroidPrintBridge(), "HisaabAndroidPrint");
            webView.addJavascriptInterface(new AndroidAuthBridge(), "HisaabAndroidAuth");
            webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    runOnUiThread(() -> handleWebPermissionRequest(request));
                }

                @Override
                public void onPermissionRequestCanceled(final PermissionRequest request) {
                    runOnUiThread(() -> {
                        if (pendingWebPermissionRequest == request) {
                            pendingWebPermissionRequest = null;
                        }
                    });
                }
            });
        }
    }

    private final class AndroidPrintBridge {
        @JavascriptInterface
        public void printHtml(final String html, final String jobName) {
            final String safeJobName =
                    (jobName != null && !jobName.trim().isEmpty())
                            ? jobName.trim()
                            : "Hisaab Invoice";

            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                PrintManager printManager =
                        (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) {
                    return;
                }

                WebView printWebView = new WebView(MainActivity.this);
                printWebView.getSettings().setJavaScriptEnabled(false);
                printWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintDocumentAdapter adapter =
                                view.createPrintDocumentAdapter(safeJobName);
                        printManager.print(
                                safeJobName,
                                adapter,
                                new PrintAttributes.Builder().build()
                        );
                    }
                });
                activePrintWebView = printWebView;
                printWebView.loadDataWithBaseURL(
                        null,
                        html,
                        "text/html",
                        "UTF-8",
                        null
                );
            });
        }
    }

    private final class AndroidAuthBridge {
        @JavascriptInterface
        public void openExternalUrl(final String url) {
            if (url == null) {
                return;
            }
            final String trimmed = url.trim();
            if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
                return;
            }
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmed));
                    intent.addCategory(Intent.CATEGORY_BROWSABLE);
                    startActivity(intent);
                } catch (Exception ignored) {
                    // No external browser handler available
                }
            });
        }
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        List<String> neededAndroidPerms = new ArrayList<>();
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                        != PackageManager.PERMISSION_GRANTED) {
                    neededAndroidPerms.add(Manifest.permission.CAMERA);
                }
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                        != PackageManager.PERMISSION_GRANTED) {
                    neededAndroidPerms.add(Manifest.permission.RECORD_AUDIO);
                }
            }
        }

        if (neededAndroidPerms.isEmpty()) {
            request.grant(request.getResources());
            return;
        }

        if (pendingWebPermissionRequest != null) {
            try {
                pendingWebPermissionRequest.deny();
            } catch (Exception ignored) {
            }
        }
        pendingWebPermissionRequest = request;
        ActivityCompat.requestPermissions(
                this,
                neededAndroidPerms.toArray(new String[0]),
                HARDWARE_PERMISSION_REQUEST_CODE
        );
    }

    @Override
    public void onRequestPermissionsResult(
            int requestCode,
            @NonNull String[] permissions,
            @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == HARDWARE_PERMISSION_REQUEST_CODE && pendingWebPermissionRequest != null) {
            PermissionRequest req = pendingWebPermissionRequest;
            pendingWebPermissionRequest = null;

            boolean allGranted = grantResults.length > 0;
            for (int result : grantResults) {
                if (result != PackageManager.PERMISSION_GRANTED) {
                    allGranted = false;
                    break;
                }
            }

            try {
                if (allGranted) {
                    req.grant(req.getResources());
                } else {
                    req.deny();
                }
            } catch (Exception ignored) {
                // Request may already be canceled if user navigated away
            }
        }
    }

    @Override
    public void onDestroy() {
        if (pendingWebPermissionRequest != null) {
            try {
                pendingWebPermissionRequest.deny();
            } catch (Exception ignored) {
            }
            pendingWebPermissionRequest = null;
        }
        activePrintWebView = null;
        super.onDestroy();
    }
}
