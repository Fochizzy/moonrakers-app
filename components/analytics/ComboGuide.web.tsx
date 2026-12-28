import React, { useEffect, useRef } from "react";
import { comboGuideUrl, comboOrigin, comboReply, comboRequest } from "@/lib/online-game/comboGuide";

export default function ComboGuide({profile}: {profile:string | null}) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    let mounted = true;
    async function receive(event: MessageEvent) {
      if (event.origin !== comboOrigin || event.source !== frame.current?.contentWindow || !comboRequest(event.data)) return;
      const reply = await comboReply(event.data.id,profile);
      if (mounted) frame.current?.contentWindow?.postMessage(reply,comboOrigin);
    }
    window.addEventListener("message",receive);
    return () => { mounted = false; window.removeEventListener("message",receive); };
  },[profile]);
  return <iframe ref={frame} title="Card combinations" src={comboGuideUrl}
    style={{border:0,flex:1,width:"100%",minHeight:0}}/>;
}
