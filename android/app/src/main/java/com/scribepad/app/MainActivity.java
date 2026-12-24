package com.scribepad.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScribePadNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
