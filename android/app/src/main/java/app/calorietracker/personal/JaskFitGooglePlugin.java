package app.calorietracker.personal;

import android.os.CancellationSignal;

import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/**
 * Sign in with Google (src/services/account.ts): the phone's own sheet of Google accounts. It gives a token that says who
 * someone is to the account server and to nobody else; nothing in their Google account is opened to jaskFit.
 */
@CapacitorPlugin(name = "JaskFitGoogle")
public class JaskFitGooglePlugin extends Plugin {
    /** token: null when the sheet was closed. client: the account server's Google client id. */
    @PluginMethod
    public void idToken(PluginCall call) {
        String client = call.getString("client", "");
        if (client.isEmpty()) { call.reject("Google sign-in isn't set up"); return; }
        GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(new GetSignInWithGoogleOption.Builder(client).build()).build();
        CredentialManager.create(getContext()).getCredentialAsync(getActivity(), request, new CancellationSignal(), ContextCompat.getMainExecutor(getContext()), new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
            @Override public void onResult(GetCredentialResponse answer) {
                Credential c = answer.getCredential();
                if (c instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) call.resolve(new JSObject().put("token", GoogleIdTokenCredential.createFrom(c.getData()).getIdToken()));
                else call.reject("Google didn't say who this is");
            }
            @Override public void onError(GetCredentialException e) {
                if (e instanceof GetCredentialCancellationException) call.resolve(new JSObject().put("token", org.json.JSONObject.NULL));
                else call.reject("Google sign-in didn't work. Try a code by email.");
            }
        });
    }
}
