import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { apiGet, apiSend, mediaUrl } from '../lib/api';
import { Button, Chip, Muted, Notice, c } from './kit';
import { useWorkspace } from './workspace';

export type ProductPhoto = {
  _id: string;
  color: string | null;
  colorKey: string | null;
  isPrimary: boolean;
  url: string | null;
  thumbUrl: string | null;
};

/** Fotografía con estado neutro: sin URL o si falla la carga, nunca se muestra una imagen rota. */
export const Photo = ({ uri, size = 48, label }: { uri?: string | null; size?: number | 'fill'; label?: string }) => {
  const [failed, setFailed] = useState(false);
  const url = mediaUrl(uri);
  useEffect(() => setFailed(false), [url]);
  const box = size === 'fill' ? { width: '100%' as const, aspectRatio: 4 / 3 } : { width: size, height: size };
  return (
    <View
      style={[box, { borderRadius: 10, overflow: 'hidden', backgroundColor: c.surface2, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }]}
      accessible={!!label}
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      {url && !failed ? (
        <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode={size === 'fill' ? 'contain' : 'cover'} onError={() => setFailed(true)} />
      ) : (
        <Text style={{ color: c.text3, fontSize: size === 'fill' ? 14 : 10, textAlign: 'center' }}>{size === 'fill' ? 'Sin fotografía' : 'Sin foto'}</Text>
      )}
    </View>
  );
};

/** Reduce a 1600 px (JPEG) y crea miniatura de 400 px en el teléfono antes de subir. */
const prepare = async (uri: string, width: number, height: number) => {
  const long = Math.max(width, height);
  const resize = (side: number) => (long > side ? [{ resize: width >= height ? { width: side } : { height: side } }] : []);
  const full = await ImageManipulator.manipulateAsync(uri, resize(1600), { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
  const thumb = await ImageManipulator.manipulateAsync(uri, resize(400), { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG });
  const blob = async (u: string) => (await fetch(u)).blob();
  return { preview: full.uri, full: await blob(full.uri), thumb: await blob(thumb.uri) };
};

type Pending = { preview: string; full: Blob; thumb: Blob };

/** Fotografías del modelo: consulta para todos; agregar, principal y eliminar según permisos. */
export const PhotoManager = ({ productId, colors, onChange }: { productId: string; colors: string[]; onChange?: (photos: ProductPhoto[]) => void }) => {
  const ws = useWorkspace();
  const canAdd = ws.canAny(['products.create', 'products.update']);
  const canEdit = ws.can('products.update');
  const [photos, setPhotos] = useState<ProductPhoto[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [color, setColor] = useState<string>('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const list = await apiGet<ProductPhoto[]>(`/catalog/models/${productId}/images?companyId=${ws.companyId}`);
      setPhotos(list);
      onChange?.(list);
    } catch (e) {
      setError(ws.reportError(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId, ws.companyId]);
  useEffect(() => {
    void load();
  }, [load]);
  const pick = async (source: 'library' | 'camera') => {
    setError('');
    try {
      if (source === 'camera') {
        // El permiso de cámara se pide solo en este momento; la galería usa el selector del sistema sin permiso global.
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) return setError('Sin permiso de cámara. Puedes habilitarlo en Ajustes o usar la galería.');
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false, exif: false };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.canceled ? null : result.assets[0];
      if (!asset) return;
      if (asset.mimeType && !['image/jpeg', 'image/png', 'image/webp'].includes(asset.mimeType)) return setError('Usa una fotografía JPG, PNG o WebP.');
      setBusy('Preparando fotografía…');
      setPending(await prepare(asset.uri, asset.width, asset.height));
      setColor(colors.length === 1 ? colors[0]! : '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No fue posible leer la fotografía.');
    } finally {
      setBusy('');
    }
  };
  const upload = async () => {
    if (!pending) return;
    setBusy('Subiendo…');
    setError('');
    try {
      const qs = new URLSearchParams({ companyId: ws.companyId, ...(color ? { color } : {}) });
      const photo = await apiSend<ProductPhoto>('POST', `/catalog/models/${productId}/images?${qs}`, pending.full, 'image/jpeg');
      await apiSend('POST', `/catalog/images/${photo._id}/thumbnail?companyId=${ws.companyId}`, pending.thumb, 'image/jpeg').catch(() => null);
      setPending(null);
      await load();
    } catch (e) {
      setError(ws.reportError(e));
    } finally {
      setBusy('');
    }
  };
  const makePrimary = async (p: ProductPhoto) => {
    setBusy('Guardando…');
    try {
      await apiSend('PATCH', `/catalog/images/${p._id}?companyId=${ws.companyId}`, { isPrimary: true });
      await load();
    } catch (e) {
      setError(ws.reportError(e));
    } finally {
      setBusy('');
    }
  };
  const remove = (p: ProductPhoto) =>
    Alert.alert('¿Eliminar fotografía?', 'Solo se elimina esta fotografía. El modelo, sus tallas y existencias no cambian.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: () => {
          setBusy('Eliminando…');
          apiSend('DELETE', `/catalog/images/${p._id}?companyId=${ws.companyId}`)
            .then(load)
            .catch((e) => setError(ws.reportError(e)))
            .finally(() => setBusy(''));
        },
      },
    ]);
  return (
    <View style={{ marginTop: 16 }}>
      <Text style={{ fontWeight: '800', color: c.text2, marginBottom: 8 }}>Fotografías</Text>
      {photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {photos.map((p, i) => (
            <View key={p._id} style={{ marginRight: 10, width: 112 }}>
              <Photo uri={p.thumbUrl} size={112} label={`Fotografía ${i + 1}${p.color ? ', ' + p.color : ''}${p.isPrimary ? ', principal' : ''}`} />
              <Muted style={{ marginTop: 4 }}>{p.isPrimary ? 'Principal' : p.color ?? 'Todos los colores'}</Muted>
              {canEdit ? (
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                  {!p.isPrimary ? (
                    <Pressable onPress={() => void makePrimary(p)} accessibilityRole="button" accessibilityLabel={`Usar fotografía ${i + 1} como principal`} style={{ paddingVertical: 6 }}>
                      <Text style={{ color: c.primary, fontWeight: '700', fontSize: 12 }}>Principal</Text>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={() => remove(p)} accessibilityRole="button" accessibilityLabel={`Eliminar fotografía ${i + 1}`} style={{ paddingVertical: 6 }}>
                    <Text style={{ color: c.danger, fontWeight: '700', fontSize: 12 }}>Eliminar</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
      ) : (
        <Muted>Este modelo aún no tiene fotografías.</Muted>
      )}
      {pending ? (
        <View style={{ marginTop: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
          <Text style={{ fontWeight: '800', color: c.text, marginBottom: 8 }}>Vista previa</Text>
          <Image source={{ uri: pending.preview }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 10, backgroundColor: c.surface2 }} resizeMode="contain" accessibilityLabel="Vista previa de la fotografía seleccionada" />
          {colors.length > 1 ? (
            <>
              <Muted style={{ marginTop: 8 }}>¿De qué color es?</Muted>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }}>
                <Chip label="Todos" active={!color} onPress={() => setColor('')} />
                {colors.map((col) => (
                  <Chip key={col} label={col} active={color === col} onPress={() => setColor(col)} />
                ))}
              </ScrollView>
            </>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Button label="Cancelar" variant="ghost" onPress={() => setPending(null)} />
            <View style={{ flex: 1 }}>
              <Button label={busy || 'Subir fotografía'} onPress={() => void upload()} disabled={!!busy} />
            </View>
          </View>
        </View>
      ) : canAdd && photos.length < 12 ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <View style={{ flex: 1 }}>
            <Button label="Elegir de la galería" variant="secondary" onPress={() => void pick('library')} disabled={!!busy} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Tomar foto" variant="secondary" onPress={() => void pick('camera')} disabled={!!busy} />
          </View>
        </View>
      ) : null}
      {busy && !pending ? <Muted style={{ marginTop: 6 }}>{busy}</Muted> : null}
      {error ? <Notice tone="error" text={error} /> : null}
    </View>
  );
};
