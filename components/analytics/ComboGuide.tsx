import React, { useRef } from "react";
import { DomWebView, type DomWebViewRef } from "@expo/dom-webview";
import { comboGuideUrl, comboReply, comboRequest } from "@/lib/online-game/comboGuide";

export default function ComboGuide({profile}: {profile:string | null}) {
  const view = useRef<DomWebViewRef>(null);
  return <DomWebView ref={view} accessibilityLabel="Card combinations" style={{flex:1}} source={{uri:comboGuideUrl}}
    onMessage={async event => {
      const {url,data} = event.nativeEvent;
      if (url !== comboGuideUrl) return;
      let message: unknown;
      try { message = JSON.parse(data); } catch { return; }
      if (!comboRequest(message)) return;
      const reply = await comboReply(message.id,profile);
      view.current?.injectJavaScript("if(location.href===" + JSON.stringify(comboGuideUrl) + "){window.dispatchEvent(new MessageEvent('message',{data:" + JSON.stringify(reply) + "}));}true;");
    }}/>;
}
