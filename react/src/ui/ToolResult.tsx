import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { useLocale } from '@astryxdesign/core/i18n';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { VStack } from '@astryxdesign/core/VStack';
import {
  hasLead,
  layoutResult,
  type ResultLayout,
  type ResultMedia,
  referencesIn,
  returnedMedia,
  withUnit,
} from '@theoremjs/web/client';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Arrive } from './arrive.tsx';
import { CardWall } from './CardWall.tsx';
import { MediaGallery, ReferencedMedia } from './ChatTranscript.tsx';
import { keyNamer } from './labels.ts';
import { useLabels } from './labels-provider.tsx';
import { PageMediaViewer, ViewerCard } from './media-viewer.tsx';
import { showsInGallery } from './reply-rows.ts';
import { keyedByContent } from './row-keys.ts';
import { ShapedData } from './ShapedData.tsx';
import { ChartCard } from './trace-patterns.tsx';
import { VoicePart } from './VoicePart.tsx';

const ToolResultChart = lazy(() =>
  import('./ToolResultCharts.tsx').then((module) => ({ default: module.ToolResultChart })),
);

/** Height a chart card holds while its module loads. */
const CHART_CARD_PX = 236;
/** Narrowest a card in the result's wall gets: wide enough for a chart's axis and bars. */
const CARD_PX = 260;

/**
 * What answers the call, laid out from the output in one wall: its figures as
 * stat cards, its series as charts, the images it returned; then its audio.
 */
function ResultLead({
  layout,
  parts = [],
}: {
  layout: ResultLayout;
  parts?: readonly ResultMedia[];
}) {
  const t = useLabels();
  const locale = useLocale();
  const decimal = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }),
    [locale],
  );
  const media = useMemo(() => returnedMedia(parts, t('@theorem.host.image')), [parts, t]);
  const references = useMemo(() => referencesIn(parts), [parts]);
  const gallery = references
    .filter(({ mimeType }) => showsInGallery(mimeType))
    .map((reference) => ({ ...reference, fromTool: true as const }));
  const others = references.filter(({ mimeType }) => !showsInGallery(mimeType));
  const [open, setOpen] = useState<number | null>(null);
  if (!hasLead(layout, media) && references.length === 0) return null;
  const { images, audio } = media;
  return (
    <VStack gap={3}>
      <CardWall minWidth={CARD_PX}>
        {layout.figures.map((figure) => (
          <Arrive key={`figure:${figure.key}`}>
            <ChartCard
              title={figure.label}
              value={withUnit(decimal.format(figure.value), figure.unit)}
            />
          </Arrive>
        ))}
        {layout.charts.map((chart) => (
          <Suspense
            key={`chart:${chart.key}`}
            fallback={
              <Arrive>
                <Skeleton height={CHART_CARD_PX} />
              </Arrive>
            }
          >
            <Arrive>
              <ToolResultChart chart={chart} />
            </Arrive>
          </Suspense>
        ))}
        {images.map((image, index) => (
          <Arrive key={`image:${image.src}`}>
            <ViewerCard
              label={image.alt || t('@theorem.host.image')}
              onClick={() => setOpen(index)}
            >
              <AspectRatio ratio={4 / 3} fit="cover">
                <img src={image.src} alt={image.alt} loading="lazy" />
              </AspectRatio>
            </ViewerCard>
          </Arrive>
        ))}
      </CardWall>
      {images.length > 0 ? (
        <PageMediaViewer
          isOpen={open !== null}
          onOpenChange={(isOpen) => {
            if (!isOpen) setOpen(null);
          }}
          media={images.map((image) => ({ type: 'image', src: image.src, alt: image.alt }))}
          index={open ?? 0}
          onIndexChange={setOpen}
        />
      ) : null}
      {keyedByContent(audio, (clip) => clip.src).map(({ item: clip, key }) => (
        <Arrive key={key}>
          <VoicePart from="assistant" src={clip.src} mimeType={clip.mimeType} />
        </Arrive>
      ))}
      {gallery.length > 0 && (
        <Arrive>
          <MediaGallery files={gallery} />
        </Arrive>
      )}
      {others.map((reference) => (
        <Arrive key={`reference:${reference.uri}`}>
          <ReferencedMedia reference={reference} />
        </Arrive>
      ))}
    </VStack>
  );
}

/**
 * A tool's output under one Response heading, led by what answers it (figures,
 * charts, the images and audio it returned), then the data itself drawn by its shape, with its JSON one
 * tap away. A payload too big to lay out, or a render that throws, shows as JSON.
 */
export function ToolResult({ output, parts }: { output: unknown; parts?: readonly ResultMedia[] }) {
  const t = useLabels();
  const layout = useMemo(() => layoutResult(output, keyNamer(t)), [output, t]);
  // why: A figure's card is its reading: the fields below don't repeat it.
  const ledKeys = useMemo(() => layout.figures.map((figure) => figure.key), [layout]);
  return (
    <ShapedData
      value={output}
      title={t('@theorem.host.response')}
      lead={<ResultLead layout={layout} parts={parts} />}
      ledKeys={ledKeys}
    />
  );
}
