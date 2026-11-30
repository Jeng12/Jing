import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { buildRouteMapHtml, RouteMapOptions } from '../utils/mapHtml';
import colors from '../theme/colors';

// Web: the same map page in an iframe.

interface Props extends RouteMapOptions {
  height?: number;
}

export default function RouteMap({ height, ...options }: Props) {
  const html = useMemo(() => buildRouteMapHtml(options), [JSON.stringify(options)]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={[styles.wrap, height ? { height } : styles.fill]}>
      <iframe title="Route map" srcDoc={html} style={{ border: 0, width: '100%', height: '100%' }} sandbox="allow-scripts" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.background },
  fill: { flex: 1 },
});
