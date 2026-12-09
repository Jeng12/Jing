import { RefObject, useEffect, useRef, useState } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { ExportFileInfo, MapCommand, MapMessage } from '../utils/mapHtml';
import type { RouteMapHandle } from '../components/RouteMap';
import { FileWriter, canSaveToGallery, createFileWriter, saveToGallery, shareFile } from '../services/exportFile';

export type ExportKind = ExportFileInfo['kind'];

export type ExportState =
  | { stage: 'idle' }
  | { stage: 'working'; kind: ExportKind; progress: number }
  | { stage: 'done'; uri: string; name: string; info: ExportFileInfo; note?: string }
  | { stage: 'error'; message: string };

const KEEP_AWAKE_TAG = 'jing-export';

/**
 * Runs an export in the map page (video, PNG or GIF): sends the command, follows its progress, writes the file
 * that comes back in chunks, and shares it or saves it to the gallery. `nameFor` names the file (without extension).
 */
export function useMapExport(mapRef: RefObject<RouteMapHandle | null>, nameFor: (info: ExportFileInfo) => string) {
  const [state, setState] = useState<ExportState>({ stage: 'idle' });
  const writerRef = useRef<{ writer: FileWriter; info: ExportFileInfo; name: string } | null>(null);

  // Keep the screen on while it runs: a sleeping phone pauses the map page.
  const working = state.stage === 'working';
  useEffect(() => {
    if (!working) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    };
  }, [working]);

  // Leaving the screen drops a half-written file.
  useEffect(
    () => () => {
      writerRef.current?.writer.abort();
      writerRef.current = null;
    },
    [],
  );

  const drop = () => {
    writerRef.current?.writer.abort();
    writerRef.current = null;
  };

  const start = (kind: ExportKind, command: MapCommand) => {
    drop();
    setState({ stage: 'working', kind, progress: 0 });
    mapRef.current?.send(command);
  };

  const cancel = () => {
    mapRef.current?.send({ type: 'cancel-export' });
    drop();
    setState({ stage: 'idle' });
  };

  /** Feed every message from the map page here; returns true when it was an export message. */
  const onMessage = async (message: MapMessage): Promise<boolean> => {
    try {
      switch (message.type) {
        case 'export-progress':
          setState(prev => (prev.stage === 'working' ? { ...prev, progress: message.value } : prev));
          return true;
        case 'export-file': {
          const { type: _type, ...info } = message;
          const name = `${nameFor(info)}.${info.ext}`;
          drop();
          writerRef.current = { writer: createFileWriter(name, info.mime), info, name };
          return true;
        }
        case 'export-chunk':
          writerRef.current?.writer.append(message.data);
          return true;
        case 'export-done': {
          const current = writerRef.current;
          writerRef.current = null;
          if (!current) return true;
          const uri = await current.writer.finish();
          setState({ stage: 'done', uri, name: current.name, info: current.info });
          return true;
        }
        case 'export-error':
          drop();
          setState({ stage: 'error', message: message.message });
          return true;
        case 'export-cancelled':
          drop();
          setState({ stage: 'idle' });
          return true;
        default:
          return false;
      }
    } catch (e) {
      drop();
      setState({ stage: 'error', message: e instanceof Error ? e.message : 'The file could not be saved.' });
      return true;
    }
  };

  const share = async () => {
    if (state.stage !== 'done') return;
    try {
      await shareFile(state.uri, state.info.mime, state.name);
    } catch (e) {
      setState({ ...state, note: e instanceof Error ? e.message : 'Could not share it.' });
    }
  };

  const save = async () => {
    if (state.stage !== 'done') return;
    try {
      await saveToGallery(state.uri, state.name);
      setState({ ...state, note: canSaveToGallery ? 'Saved to your gallery.' : 'Downloaded.' });
    } catch (e) {
      setState({ ...state, note: e instanceof Error ? e.message : 'Could not save it.' });
    }
  };

  const close = () => setState({ stage: 'idle' });

  return { state, start, cancel, onMessage, share, save, close };
}
