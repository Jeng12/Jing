import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { buildRouteMapHtml, RouteMapOptions } from '../utils/mapHtml';
import colors from '../theme/colors';

// Android/iOS: the animated route map in a WebView. Web resolves to RouteMap.web.tsx.

interface Props extends RouteMapOptions {
  height?: number;
}

export default function RouteMap({ height, ...options }: Props) {
  const html = useMemo(() => buildRouteMapHtml(options), [JSON.stringify(options)]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={[styles.wrap, height ? { height } : styles.fill]}>
      <WebView
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://jing.app/' }}
        style={styles.web}
        javaScriptEnabled
        domStorageEnabled
        nestedScrollEnabled
        setSupportMultipleWindows={false}
        overScrollMode="never"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.background },
  fill: { flex: 1 },
  web: { flex: 1, backgroundColor: colors.background },
});
