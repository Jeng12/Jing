import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { buildRouteMapHtml, MapCommand, MapMessage, RouteMapOptions, routeMapKey } from '../utils/mapHtml';
import colors from '../theme/colors';

// Web: the same map page in an iframe; messages go through postMessage.

interface Props extends RouteMapOptions {
  height?: number;
  onMessage?: (message: MapMessage) => void;
}

export interface RouteMapHandle {
  send: (command: MapCommand) => void;
}


const RouteMap = forwardRef<RouteMapHandle, Props>(function RouteMap({ height, onMessage, ...options }, ref) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const handlerRef = useRef(onMessage);
  handlerRef.current = onMessage;
  const html = useMemo(() => buildRouteMapHtml(options), [routeMapKey(options)]); // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(
    ref,
    () => ({ send: command => frameRef.current?.contentWindow?.postMessage(JSON.stringify({ ...command, jing: 1 }), '*') }),
    [],
  );

  useEffect(() => {
    const listen = (event: MessageEvent) => {
      if (!handlerRef.current || event.source !== frameRef.current?.contentWindow || typeof event.data !== 'string') return;
      try {
        handlerRef.current(JSON.parse(event.data) as MapMessage);
      } catch {
        // not one of ours
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  return (
    <View style={[styles.wrap, height ? { height } : styles.fill]}>
      <iframe
        ref={frameRef}
        title="Route map"
        srcDoc={html}
        style={{ border: 0, width: '100%', height: '100%' }}
        sandbox="allow-scripts"
      />
    </View>
  );
});

export default RouteMap;

const styles = StyleSheet.create({
  wrap: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.background },
  fill: { flex: 1 },
});
