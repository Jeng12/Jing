import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { buildRouteMapHtml, MapCommand, MapMessage, RouteMapOptions, routeMapKey } from '../utils/mapHtml';
import colors from '../theme/colors';

// Android/iOS: the animated route map in a WebView. Web resolves to RouteMap.web.tsx.

interface Props extends RouteMapOptions {
  height?: number;
  /** Messages from the page (video export progress and data). */
  onMessage?: (message: MapMessage) => void;
}

export interface RouteMapHandle {
  send: (command: MapCommand) => void;
}


const RouteMap = forwardRef<RouteMapHandle, Props>(function RouteMap({ height, onMessage, ...options }, ref) {
  const webRef = useRef<WebView>(null);
  const html = useMemo(() => buildRouteMapHtml(options), [routeMapKey(options)]); // eslint-disable-line react-hooks/exhaustive-deps
  const source = useMemo(() => ({ html, baseUrl: 'https://jing.app/' }), [html]);

  useImperativeHandle(
    ref,
    () => ({
      send: command => {
        webRef.current?.injectJavaScript(`window.__jing && window.__jing.command(${JSON.stringify(command)}); true;`);
      },
    }),
    [],
  );

  return (
    <View style={[styles.wrap, height ? { height } : styles.fill]}>
      <WebView
        ref={webRef}
        originWhitelist={['*']}
        source={source}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        nestedScrollEnabled
        setSupportMultipleWindows={false}
        overScrollMode="never"
        onMessage={event => {
          if (!onMessage) return;
          try {
            onMessage(JSON.parse(event.nativeEvent.data) as MapMessage);
          } catch {
            // not one of ours
          }
        }}
      />
    </View>
  );
});

export default RouteMap;

const styles = StyleSheet.create({
  wrap: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.background },
  fill: { flex: 1 },
  web: { flex: 1, backgroundColor: colors.background },
});
