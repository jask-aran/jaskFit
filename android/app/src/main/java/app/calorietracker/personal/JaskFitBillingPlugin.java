package app.calorietracker.personal;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClient.ProductType;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Collections;
import java.util.List;

/**
 * jaskFit Pro, the subscription, sold by Google Play (src/services/billing.ts). It's the app's only one, so any subscription
 * the Play account has here is it. Only a copy installed from the Play Store sells it: Google refuses any other.
 */
@CapacitorPlugin(name = "JaskFitBilling")
public class JaskFitBillingPlugin extends Plugin {
    static final String PRODUCT = "pro";
    private BillingClient client;
    private PluginCall buying;

    @Override
    public void load() {
        client = BillingClient.newBuilder(getContext()).setListener(this::updated)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection().build();
    }
    @Override protected void handleOnDestroy() { client.endConnection(); }

    private boolean sells() {
        Context c = getContext();
        try {
            String by = Build.VERSION.SDK_INT >= 30 ? c.getPackageManager().getInstallSourceInfo(c.getPackageName()).getInstallingPackageName()
                : c.getPackageManager().getInstallerPackageName(c.getPackageName());
            return "com.android.vending".equals(by);
        } catch (PackageManager.NameNotFoundException e) { return false; }
    }

    private interface Then { void run(boolean ok); }
    private void connected(Then then) {
        if (client.isReady()) { then.run(true); return; }
        client.startConnection(new BillingClientStateListener() {
            private boolean answered;
            @Override public void onBillingSetupFinished(BillingResult r) { if (answered) return; answered = true; then.run(r.getResponseCode() == BillingResponseCode.OK); }
            // It reconnects by itself on the next question.
            @Override public void onBillingServiceDisconnected() { }
        });
    }

    /** known: Google answered, so owned can be believed. */
    @PluginMethod
    public void state(PluginCall call) {
        JSObject told = new JSObject().put("sells", sells()).put("known", false).put("owned", false).put("pending", false).put("plans", new JSArray());
        if (!sells()) { call.resolve(told); return; }
        connected(ok -> {
            if (!ok) { call.resolve(told); return; }
            client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(ProductType.SUBS).build(), (r, purchases) -> {
                if (r.getResponseCode() == BillingResponseCode.OK) {
                    boolean owned = false, pending = false;
                    for (Purchase p : purchases) {
                        if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED && !p.isSuspended()) { owned = true; told.put("token", p.getPurchaseToken()); acknowledge(p); }
                        if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) pending = true;
                    }
                    told.put("known", true).put("owned", owned).put("pending", pending);
                }
                product(d -> { told.put("plans", plans(d)); call.resolve(told); });
            });
        });
    }

    private interface Found { void run(ProductDetails d); }
    private void product(Found then) {
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(
            QueryProductDetailsParams.Product.newBuilder().setProductId(PRODUCT).setProductType(ProductType.SUBS).build())).build(), (r, found) -> {
            List<ProductDetails> all = found.getProductDetailsList();
            then.run(r.getResponseCode() == BillingResponseCode.OK && !all.isEmpty() ? all.get(0) : null);
        });
    }
    /** Each plan at its own price. An offer on top of one (an introductory price) has an offer id, and isn't used. */
    private JSArray plans(ProductDetails d) {
        JSArray out = new JSArray();
        if (d == null || d.getSubscriptionOfferDetails() == null) return out;
        for (ProductDetails.SubscriptionOfferDetails o : d.getSubscriptionOfferDetails()) {
            if (o.getOfferId() != null) continue;
            List<ProductDetails.PricingPhase> phases = o.getPricingPhases().getPricingPhaseList();
            ProductDetails.PricingPhase price = phases.get(phases.size() - 1);
            out.put(new JSObject().put("id", o.getBasePlanId()).put("price", price.getFormattedPrice()).put("period", price.getBillingPeriod()));
        }
        return out;
    }

    /** Opens Google's own payment sheet. done: it was paid for. Closing the sheet isn't an error. */
    @PluginMethod
    public void subscribe(PluginCall call) {
        String plan = call.getString("plan", "");
        connected(ok -> {
            if (!ok) { call.reject("Google Play can't be reached"); return; }
            product(d -> {
                String token = null;
                if (d != null && d.getSubscriptionOfferDetails() != null) for (ProductDetails.SubscriptionOfferDetails o : d.getSubscriptionOfferDetails())
                    if (o.getOfferId() == null && o.getBasePlanId().equals(plan)) token = o.getOfferToken();
                if (token == null) { call.reject("Google Play can't be reached"); return; }
                BillingFlowParams flow = BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(
                    BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).setOfferToken(token).build())).build();
                getActivity().runOnUiThread(() -> {
                    if (buying != null) finish(false, null);
                    buying = call;
                    BillingResult r = client.launchBillingFlow(getActivity(), flow);
                    if (r.getResponseCode() != BillingResponseCode.OK) finish(false, r);
                });
            });
        });
    }
    private synchronized void finish(boolean done, BillingResult failed) {
        PluginCall call = buying; buying = null;
        if (call == null) return;
        int code = failed == null ? BillingResponseCode.OK : failed.getResponseCode();
        // Already theirs: what's asked next finds it.
        if (code == BillingResponseCode.OK || code == BillingResponseCode.USER_CANCELED || code == BillingResponseCode.ITEM_ALREADY_OWNED) call.resolve(new JSObject().put("done", done || code == BillingResponseCode.ITEM_ALREADY_OWNED));
        else call.reject("Google Play couldn't take the payment");
    }

    /** Google says what became of a payment, whether it was made here or finished later. */
    private void updated(BillingResult r, List<Purchase> purchases) {
        boolean paid = false;
        if (r.getResponseCode() == BillingResponseCode.OK && purchases != null) for (Purchase p : purchases)
            if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) { paid = true; acknowledge(p); }
        finish(paid, r);
        notifyListeners("changed", new JSObject());
    }
    /** Unless the app says it has given what was paid for, Google refunds it after three days. Asked again at each launch until it takes. */
    private void acknowledge(Purchase p) {
        if (!p.isAcknowledged()) client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), r -> { });
    }

    /** Google Play's page for this subscription, where it's changed or cancelled. */
    @PluginMethod
    public void manage(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/account/subscriptions?sku=" + PRODUCT + "&package=" + getContext().getPackageName())));
            call.resolve();
        } catch (android.content.ActivityNotFoundException e) { call.reject("Google Play isn't on this phone"); }
    }
}
