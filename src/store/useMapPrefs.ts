import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MapStyleKey, RouteColorMode } from '../utils/mapHtml';

// The map style and route colouring the user last picked, remembered across screens and launches.

const KEY = 'jing.mapPrefs.v1';

export interface MapPrefs {
  style: MapStyleKey;
  colorMode: RouteColorMode;
}

const DEFAULTS: MapPrefs = { style: 'dark', colorMode: 'solid' };

export function useMapPrefs(): [MapPrefs, (change: Partial<MapPrefs>) => void] {
  const [prefs, setPrefs] = useState<MapPrefs>(DEFAULTS);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then(raw => raw && setPrefs({ ...DEFAULTS, ...(JSON.parse(raw) as Partial<MapPrefs>) }))
      .catch(() => undefined);
  }, []);
  const update = useCallback((change: Partial<MapPrefs>) => {
    setPrefs(prev => {
      const next = { ...prev, ...change };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);
  return [prefs, update];
}
