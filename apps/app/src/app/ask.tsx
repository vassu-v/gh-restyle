import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { isSafeLink } from '@gitling/design';
import { useDesign } from '@/design/DesignProvider';
import { BLOCKED_LINK_MESSAGE } from '@/lib/links';
import { Button, T } from '@/ui/primitives';

const hostOf = (tpl: string) => { try { const u = new URL(tpl.replace('{query}', 'q')); return u.host || u.protocol; } catch { return 'a link'; } };

/** "Ask first" tiles: type something, then go to a search or a link built from it. */
export default function Ask() {
  const { design, tokens: t } = useDesign();
  // The prompt and link come from your own "ask first" tile, never from the URL (see openTarget).
  const { tile: tileId } = useLocalSearchParams<{ tile?: string }>();
  const target = design.tiles.find((x) => x.id === tileId)?.target;
  const ask = target?.type === 'ask' ? target : null;
  const prompt = ask?.prompt ?? 'This shortcut no longer exists.';
  const template = ask?.template ?? '';
  const dest = ask?.dest ?? 'issues';
  const [v, setV] = useState('');
  const [blocked, setBlocked] = useState(false);
  function go() {
    const q = v.trim(); if (!q || !ask) return;
    if (dest === 'link') {
      // The design's schema already refused unsafe templates; check the built URL again anyway.
      const url = template.replace('{query}', encodeURIComponent(q));
      if (!isSafeLink(url)) { setBlocked(true); return; } // stays open and says why
      Linking.openURL(url).catch(() => {}); router.back(); return;
    }
    router.replace({ pathname: '/search', params: { q: template.replace('{query}', q), kind: dest === 'repos' ? 'repos' : 'issues', title: q } });
  }
  return (
    <Pressable onPress={() => router.back()} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', paddingTop: 120, paddingHorizontal: 16 }}>
      <Pressable onPress={() => {}} style={{ alignSelf: 'center', width: '100%', maxWidth: 480, backgroundColor: t.c.el, borderRadius: 22, borderWidth: 1, borderColor: t.c.line2, padding: 16, gap: 12 }}>
        <T v="bodyStrong" style={{ fontSize: 17 }}>{prompt}</T>
        <TextInput autoFocus value={v} onChangeText={(x) => { setV(x); setBlocked(false); }} onSubmitEditing={go} returnKeyType="go" autoCapitalize="none" autoCorrect={false} placeholder="Type here"
          placeholderTextColor={t.c.dim} style={{ padding: 12, borderRadius: 13, backgroundColor: t.c.el2, color: t.c.fg, fontFamily: t.font.ui.regular, fontSize: 15 }} />
        {dest === 'link' && ask ? <T v="monoS" c="mut" lines={1}>opens {hostOf(template)}</T> : null}
        {blocked ? <T v="sub" c="bad">{BLOCKED_LINK_MESSAGE}</T> : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label={dest === 'link' ? 'Open' : 'Search'} disabled={!v.trim() || !ask} onPress={go} style={{ flex: 1 }} />
          <Button kind="quiet" label="Cancel" onPress={() => router.back()} />
        </View>
      </Pressable>
    </Pressable>
  );
}
