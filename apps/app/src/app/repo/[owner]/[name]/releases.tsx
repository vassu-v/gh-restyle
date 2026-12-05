import type { Release } from '@gitling/github';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useTokens } from '@/design/DesignProvider';
import { useReleases } from '@/data/queries';
import { rel } from '@/lib/format';
import { openUrl } from '@/lib/links';
import { Markdown } from '@/ui/Markdown';
import { BackHeader, Button, Empty, ErrorNote, Loading, Panel, Row, Screen, T } from '@/ui/primitives';

const size = (b: number) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} KB` : `${b} B`);

/** A repo's releases, newest first: notes, and the files to download (they open in the browser). */
export default function Releases() {
  const { owner, name } = useLocalSearchParams<{ owner: string; name: string }>();
  const q = useReleases(owner, name);
  const items = q.data?.pages.flat() ?? [];
  return (
    <Screen header={<BackHeader title={`${owner}/${name}`} />}>
      <View style={{ paddingHorizontal: 18, paddingBottom: 8 }}><T v="h1">Releases</T></View>
      {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error} onRetry={() => q.refetch()} /> : !items.length ? <Empty title="no releases yet" /> : (
        <>
          {items.map((r, i) => <ReleaseCard key={r.id} r={r} latest={i === 0 && !r.prerelease && !r.draft} owner={owner} name={name} />)}
          {q.hasNextPage ? <View style={{ padding: 14 }}><Button kind="quiet" label={q.isFetchingNextPage ? 'Loading…' : 'Load more'} disabled={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} /></View> : null}
        </>
      )}
    </Screen>
  );
}

function ReleaseCard({ r, latest, owner, name }: { r: Release; latest: boolean; owner: string; name: string }) {
  const t = useTokens();
  const tagLabel = r.draft ? 'draft' : r.prerelease ? 'pre-release' : latest ? 'latest' : null;
  return (
    <Panel style={{ marginHorizontal: 14, marginBottom: 12, padding: 16, gap: 10 }}>
      <View style={{ gap: 4 }}>
        <T v="h2">{r.name || r.tag_name}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <T v="monoS" c="mut" lines={1} style={{ flexShrink: 1 }}>{r.tag_name} · {r.author.login} · {rel(r.published_at ?? r.created_at)}</T>
          {tagLabel ? <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, borderWidth: 1, borderColor: latest ? t.c.ok : t.c.line2 }}>
            <T v="monoS" style={{ color: latest ? t.c.ok : t.c.mut }}>{tagLabel}</T></View> : null}
        </View>
      </View>
      {r.body ? <Markdown source={r.body} base={{ owner, repo: name, ref: r.tag_name }} /> : null}
      {r.assets.length ? (
        <View style={{ marginHorizontal: -16 }}>
          {r.assets.map((a) => <Row key={a.id} icon="download" mono title={a.name} sub={`${size(a.size)} · ${a.download_count} downloads`} onPress={() => openUrl(a.browser_download_url)} />)}
        </View>
      ) : null}
      <Button kind="quiet" icon="arrow-up-right" label="Open on GitHub" onPress={() => openUrl(r.html_url)} />
    </Panel>
  );
}
