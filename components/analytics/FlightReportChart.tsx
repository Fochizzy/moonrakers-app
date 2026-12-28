import React, { useMemo, useState } from "react";
import { Image, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import {
  buildFlightChart, flightCardThumbnail, flightChartChoices, flightChartNote, flightChartOrders, flightValue, visibleFlightChartItems,
  exampleForCard, flightRowEvidence, outcomeDots, type CardExample, type FlightChartBar, type FlightChartOrder, type FlightRow, type FlightSection,
} from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { colors } from "@/theme/colors";
import { CoachExampleLink } from "./FlightCardGallery";

const series = [colors.accent.signal, colors.accent.warning] as const;
const pageSize = 6;
type Option = { id: string; label: string };

export function FlightPicker({ label, value, options, onChoose }: {
  label: string; value: string; options: Option[]; onChoose: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find(option => option.id === value);
  return <View style={styles.picker}>
    <Pressable accessibilityRole="button" accessibilityLabel={label + ", " + selected?.label}
      accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.pickerHead}>
      <Text variant="caption">{label}</Text><Text variant="button" style={styles.flex}>{selected?.label}</Text>
      <Text aria-hidden>{open ? "−" : "⌄"}</Text>
    </Pressable>
    {open && <View style={styles.options}>{options.map(option => <Pressable key={option.id}
      accessibilityRole="radio" accessibilityState={{ checked: option.id === value }}
      onPress={() => { onChoose(option.id); setOpen(false); }} style={styles.option}>
      <Text style={option.id === value ? styles.chosen : undefined}>{option.label}</Text>
    </Pressable>)}</View>}
  </View>;
}

function Track({ bars, zero, first = 0 }: { bars: FlightChartBar[]; zero: number; first?: number }) {
  return <View accessible={false} style={styles.track}>
    {bars.map((bar, i) => <View key={bar.label} style={[styles.fill, {
      left: (bar.left + "%") as `${number}%`, width: (bar.width + "%") as `${number}%`, backgroundColor: series[first + i],
    }]} />)}
    {zero > 0 && <View style={[styles.zero, { left: (zero + "%") as `${number}%` }]} />}
  </View>;
}

function CardPicture({ uri, large = false }: { uri: string; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <Text variant="caption">Art unavailable</Text>;
  return <Image source={{ uri: large ? uri : flightCardThumbnail(uri) }} resizeMode="contain" accessible={false} style={large ? styles.largeArt : styles.thumb}
    onError={() => setFailed(true)} />;
}

export default function FlightReportChart({ section, rows, controls = true, examples = null }: {
  section: FlightSection; rows: FlightRow[]; controls?: boolean; examples?: CardExample[] | null;
}) {
  const choices = useMemo(() => flightChartChoices(section), [section]);
  const [choiceId, setChoiceId] = useState(choices[0]!.id);
  const [order, setOrder] = useState<FlightChartOrder>("report");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ uri: string; title: string } | null>(null);
  const choice = choices.find(option => option.id === choiceId) ?? choices[0]!;
  const chart = useMemo(() => buildFlightChart(section, rows, choice), [section, rows, choice]);
  const items = useMemo(() => visibleFlightChartItems(chart, search, order), [chart, search, order]);
  const shown = items.slice(0, limit);
  const note = flightChartNote(section, choice, items);
  const hasArt = shown.some(item => item.art);
  const noPublished = chart.items.every(item => item.bars.every(bar => bar.value === null));
  return <SectionCard title={section.title} plainTitle>
    {controls && <>
    <FlightPicker label="Chart measure" value={choice.id} options={choices} onChoose={id => { setChoiceId(id); setLimit(pageSize); }} />
    <FlightPicker label="Order" value={order} options={flightChartOrders.map(item => ({ id: item.key, label: item.label }))}
      onChoose={id => { setOrder(id as FlightChartOrder); setLimit(pageSize); }} />
    <TextInput accessibilityLabel="Find a breakdown" placeholder="Find a breakdown by name" value={search} autoCapitalize="none"
      placeholderTextColor={colors.text.muted} onChangeText={text => { setSearch(text); setLimit(pageSize); }} style={styles.search} />
    </>}
    <View style={styles.legend}>{chart.legends.map((label, i) => <View key={label} style={styles.legendEntry}>
      <View style={[styles.swatch, { backgroundColor: series[i] }]} /><Text variant="caption">{label}</Text></View>)}</View>
    <Text variant="caption" accessibilityLiveRegion="polite">{shown.length} of {items.length} breakdowns</Text>
    {note && <View style={styles.insight}><Text>{note}</Text></View>}
    {noPublished && !note && <Text variant="caption">This measure has no published value yet. Open a breakdown for its sample.</Text>}
    {!!shown.length && !noPublished && <View style={[styles.axis, hasArt && styles.axisWithArt]}>
      <Text variant="caption">{chart.low}</Text>{chart.zero > 0 && <Text variant="caption">0</Text>}<Text variant="caption">{chart.high}</Text>
    </View>}
    {shown.map(item => {
      const open = expanded === item.key;
      const dots = section.columns[0]?.format === "correlation" && choice.id === "compare" ? outcomeDots(item.row) : null;
      const evidence = flightRowEvidence(item.row) ?? (section.sample + " · " + item.row.n.toLocaleString("en-US"));
      const exampleCard = item.art && /\/(crew|parts|sorelia|actions)\//.test(item.art) ? item.art.split("/").pop()!.slice(0,-5) : null;
      const example = exampleCard ? exampleForCard(examples ?? [],exampleCard,section.id,item.row.cohort === "yours",choice.id) : undefined;
      return <View key={item.key} style={styles.row}><View style={styles.rowLine}>
        {item.art ? <Pressable accessibilityRole="button" accessibilityLabel={"View artwork for " + item.title}
          onPress={() => setPreview({ uri: item.art!, title: item.title })} style={styles.artButton}>
          <CardPicture uri={item.art} /><Text variant="caption" style={styles.artLabel}>View card</Text>
        </Pressable> : hasArt ? <View style={styles.artSpace} /> : null}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
          accessibilityLabel={[item.title, ...item.bars.map(bar => bar.label + " " + bar.text), dots?.label, evidence, "All figures"].filter(Boolean).join(". ")}
          onPress={() => setExpanded(open ? null : item.key)} style={styles.rowBody}>
          <View style={styles.rowLine}><Text variant="button" style={styles.flex}>{item.title}</Text><Text variant="caption">{open ? "−" : "+"}</Text></View>
          <View style={styles.values}>{item.bars.map((bar, i) => <Text key={bar.label} style={[styles.value, { color: series[i] }]}>{bar.text}</Text>)}</View>
          {dots ? <><View style={styles.dotTrack}><View style={styles.dotBaseline} />
            {dots.first !== null && dots.second !== null && <View style={[styles.dotLine, {
              left: (Math.min(dots.first,dots.second)*100+"%") as `${number}%`, width: (Math.abs(dots.first-dots.second)*100+"%") as `${number}%`,
            }]} />}
            {[dots.first,dots.second].map((v,i) => v !== null && <View key={i} style={[styles.dot, i === 1 && styles.ring, {left:(v*100+"%") as `${number}%`}]} />)}
          </View><Text variant="caption">{dots.label}</Text></> : !noPublished && (choice.stacked ? <Track bars={item.bars} zero={chart.zero} /> :
            item.bars.map((bar, i) => <Track key={bar.label} bars={[bar]} zero={chart.zero} first={i} />))}
          <Text variant="caption">{evidence}</Text>
        </Pressable></View>
        {exampleCard && (open || example) && <CoachExampleLink example={example} unavailable={examples === null} />}
        {open && <View style={styles.metrics}>{[{ label: section.sample, value: String(item.row.n) },
          ...section.columns.map((column, index) => ({ label: column.label, value: flightValue(item.row, column, index) }))].map(metric =>
          <View key={metric.label} style={styles.metric}><Text variant="caption">{metric.label}</Text><Text variant="button">{metric.value}</Text></View>)}
        </View>}
      </View>;
    })}
    {items.length === 0 && <><Text>No breakdowns match your search.</Text><ActionButton title="Clear search" variant="ghost" onPress={() => setSearch("")} /></>}
    {items.length > limit && <ActionButton title={"Show " + Math.min(pageSize, items.length - limit) + " more"} variant="ghost" onPress={() => setLimit(limit + pageSize)} />}
    <Modal visible={preview !== null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
      {preview && <View style={styles.overlay}><View accessibilityViewIsModal style={styles.viewer}>
        <Text variant="sectionTitle">{preview.title}</Text><ScrollView contentContainerStyle={styles.previewScroll}>
          <CardPicture uri={preview.uri} large /></ScrollView>
        <ActionButton title="Close card" variant="primary" onPress={() => setPreview(null)} />
      </View></View>}
    </Modal>
  </SectionCard>;
}

const styles = StyleSheet.create({
  dotTrack: { height: 14, marginHorizontal: 6, justifyContent: "center" },
  dotBaseline: { height: 2, backgroundColor: colors.border.strong },
  dotLine: { position: "absolute", top: 6, height: 2, backgroundColor: colors.text.secondary },
  dot: { position: "absolute", top: 3, marginLeft: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: series[0] },
  ring: { top: 1, marginLeft: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: "transparent", borderWidth: 2, borderColor: series[1] },
  flex: { flex: 1, minWidth: 0 },
  picker: { borderWidth: 1, borderColor: colors.border.strong, borderRadius: 8, overflow: "hidden" },
  pickerHead: { flexDirection: "row", gap: 9, alignItems: "center", minHeight: 42, paddingHorizontal: 10, paddingVertical: 5 },
  options: { borderTopWidth: 1, borderColor: colors.border.subtle },
  option: { minHeight: 40, paddingVertical: 8, paddingHorizontal: 12, justifyContent: "center" },
  chosen: { color: colors.accent.signal, fontWeight: "700" },
  search: { color: colors.text.primary, borderWidth: 1, borderColor: colors.border.strong, borderRadius: 8, paddingHorizontal: 10, minHeight: 42 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  legendEntry: { flexDirection: "row", gap: 5, alignItems: "center" },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  insight: { padding: 8, borderLeftWidth: 3, borderColor: colors.accent.signal, backgroundColor: colors.surface.overlay },
  axis: { flexDirection: "row", justifyContent: "space-between" },
  axisWithArt: { marginLeft: 82 },
  row: { paddingVertical: 7, borderTopWidth: 1, borderColor: colors.border.strong, gap: 7 },
  rowLine: { flexDirection: "row", gap: 8, alignItems: "center" },
  rowBody: { flex: 1, minWidth: 0, gap: 4, paddingVertical: 5 },
  values: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  value: { fontVariant: ["tabular-nums"], fontWeight: "700", fontSize: 13 },
  track: { height: 7, borderRadius: 3, overflow: "hidden", backgroundColor: colors.surface.elevated },
  fill: { position: "absolute", top: 0, bottom: 0 },
  zero: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: colors.text.secondary },
  artSpace: { width: 74 },
  artButton: { width: 74, borderRadius: 5, backgroundColor: colors.surface.overlay, alignItems: "center", overflow: "hidden" },
  thumb: { width: 74, height: 87 },
  artLabel: { fontSize: 10 },
  metrics: { padding: 8, borderRadius: 8, backgroundColor: colors.surface.overlay, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  metric: { flexGrow: 1, flexBasis: "44%", padding: 3 },
  overlay: { flex: 1, justifyContent: "center", padding: 18, backgroundColor: colors.background.deep },
  viewer: { width: "100%", maxWidth: 450, maxHeight: "95%", alignSelf: "center", gap: 10, padding: 15, borderRadius: 14, backgroundColor: colors.surface.card },
  previewScroll: { alignItems: "center" },
  largeArt: { width: "100%", height: 380 },
});
