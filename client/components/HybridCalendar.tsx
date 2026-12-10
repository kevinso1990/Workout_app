import React, { useMemo } from "react";
import { View, StyleSheet, Pressable } from "react-native";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/ThemedText";
import { Spacing, BorderRadius, Colors, FontFamily } from "@/constants/theme";
import type { Palette } from "@/constants/palettes";
import { PanelFill, panelFrame } from "@/components/surface/Panel";
import { useTheme } from "@/hooks/useTheme";
import type { DaySessionSummary } from "@/lib/workoutCalendar";
import { dateKeyFromIso } from "@/lib/workoutCalendar";

type HybridCalendarProps = {
  month: Date;
  summaries: Map<string, DaySessionSummary>;
  selectedDateKey: string | null;
  onSelectDate: (dateKey: string) => void;
};

const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/**
 * Only as many weeks as the month actually spans.
 *
 * The old grid always emitted 42 cells, so a month that fits in five rows still
 * rendered a sixth row of greyed-out next-month numbers — an empty band under
 * the calendar that made the screen look padded out with nothing.
 */
function buildMonthGrid(month: Date): { date: Date; inMonth: boolean }[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday-based week
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((startOffset + daysInMonth) / 7);

  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - startOffset);

  const cells: { date: Date; inMonth: boolean }[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + i);
    cells.push({ date, inMonth: date.getMonth() === month.getMonth() });
  }
  return cells;
}

/**
 * Month grid for the training calendar.
 *
 * The encoding follows the Chalk & Iron rule that colour is not decoration: a
 * day you trained is a chalk-filled tile (the same treatment as a primary
 * action), a day with sport/cardio is an iron tile carrying a hairline marker,
 * and both together get the filled tile plus the marker. The previous version
 * used an amber dot, which reads as a plate colour and so implied a load
 * intensity it never meant.
 */
export function HybridCalendar({
  month,
  summaries,
  selectedDateKey,
  onSelectDate,
}: HybridCalendarProps) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation();
  const todayKey = dateKeyFromIso(new Date().toISOString());
  const cells = buildMonthGrid(month);

  return (
    <View style={styles.wrap}>
      <PanelFill />
      <View style={styles.weekRow}>
        {WEEKDAY_KEYS.map((key) => (
          <ThemedText key={key} style={styles.weekday}>
            {t(`days.${key}`)}
          </ThemedText>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map(({ date, inMonth }) => {
          const dateKey = dateKeyFromIso(date.toISOString());
          const summary = summaries.get(dateKey);
          const isToday = dateKey === todayKey;
          const isSelected = dateKey === selectedDateKey;
          const hasStrength = (summary?.strengthCount ?? 0) > 0;
          const hasCardio = (summary?.cardioCount ?? 0) > 0;

          return (
            <View key={dateKey} style={styles.cellSlot}>
              <Pressable
                onPress={() => onSelectDate(dateKey)}
                style={({ pressed }) => [
                  styles.cell,
                  !inMonth && styles.cellOutside,
                  hasStrength && styles.cellTrained,
                  !hasStrength && hasCardio && styles.cellCardio,
                  isToday && !isSelected && styles.cellToday,
                  isSelected && styles.cellSelected,
                  pressed && styles.cellPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel={dateKey}
                testID={`calendar-day-${dateKey}`}
              >
                <ThemedText
                  style={[
                    styles.dayNum,
                    !inMonth && styles.dayNumOutside,
                    hasStrength && styles.dayNumOnChalk,
                  ]}
                >
                  {date.getDate()}
                </ThemedText>

                {hasCardio ? (
                  <View
                    style={[styles.cardioBar, hasStrength && styles.cardioBarOnChalk]}
                  />
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </View>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={styles.legendSwatchTrained} />
          <ThemedText style={styles.legendText}>
            {t("calendar.legendStrength")}
          </ThemedText>
        </View>
        <View style={styles.legendItem}>
          <View style={styles.legendSwatchCardio}>
            <View style={styles.cardioBar} />
          </View>
          <ThemedText style={styles.legendText}>
            {t("calendar.legendCardio")}
          </ThemedText>
        </View>
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) => StyleSheet.create({
  wrap: {
    ...panelFrame(c),
    padding: Spacing.md,
  },
  weekRow: {
    flexDirection: "row",
    marginBottom: Spacing.sm,
  },
  weekday: {
    flex: 1,
    textAlign: "center",
    fontSize: 10,
    fontWeight: "600",
    color: c.chalkFaint,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  // The slot holds the 1/7 column width; the tile inside is inset so tiles read
  // as separate pieces of material rather than one continuous block. Just under
  // 1/7: at an exact 14.2857% rounding pushed the seventh day of a row onto the
  // next line at some widths, shifting every date under the wrong weekday.
  cellSlot: {
    width: "14.28%",
    aspectRatio: 1,
    padding: 4,
  },
  // A plain number on an untrained day; only days with training get a
  // shape. 35 grey tiles made the five trained days hard to find.
  cell: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "transparent",
    gap: 2,
  },
  cellOutside: {
    backgroundColor: "transparent",
  },
  cellTrained: {
    backgroundColor: c.primary,
  },
  cellCardio: {
    borderColor: c.chalkDim,
  },
  // Today is "now": edged in the signal colour.
  cellToday: {
    borderColor: c.signal,
  },
  cellSelected: {
    borderColor: c.chalk,
    borderWidth: 2,
  },
  cellPressed: {
    opacity: 0.75,
  },
  dayNum: {
    fontSize: 15,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
    color: c.chalk,
  },
  dayNumOutside: {
    color: c.chalkFaint,
  },
  dayNumOnChalk: {
    color: c.onChalk,
  },
  cardioBar: {
    width: 12,
    height: 2,
    borderRadius: 1,
    backgroundColor: c.chalkDim,
  },
  cardioBarOnChalk: {
    backgroundColor: c.onChalk,
  },
  legend: {
    flexDirection: "row",
    justifyContent: "center",
    gap: Spacing.lg,
    marginTop: Spacing.md,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendSwatchTrained: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: c.primary,
  },
  legendSwatchCardio: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: c.chalkDim,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingBottom: 2,
  },
  legendText: {
    fontSize: 12,
    color: c.chalkDim,
  },
});
