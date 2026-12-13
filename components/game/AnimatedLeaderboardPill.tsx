import React, { useEffect } from 'react';
import { Animated, Image, View } from 'react-native';

import Text from '@/components/ui/Text';
import type { LeaderboardEntry } from '@/engine/gameEngine';
import { glowStyle, withAlpha } from '@/utils/gameScreenTheme';
import { PLAYER_SHIP_ICONS } from '@/utils/iconAccess';
import { resolveStoredPlayerColor } from '@/utils/playerColor';
import { getPlayerAccentColor } from '@/utils/turnTheme';

import { UI } from './gameScreenUi';
import { styles } from './gameScreenStyles';

export default function AnimatedLeaderboardPill({
  entry,
  rank,
  activePlayerId,
  conceded = false,
  targetPrestige = null,
}: {
  entry: LeaderboardEntry;
  rank: number;
  activePlayerId?: string;
  conceded?: boolean;
  targetPrestige?: number | null;
}) {
  const motion = React.useRef(new Animated.Value(0)).current;
  const previousRankRef = React.useRef(rank);

  useEffect(() => {
    const previousRank = previousRankRef.current;
    if (previousRank === rank) return;

    const direction = previousRank > rank ? -1 : 1;
    motion.stopAnimation();
    motion.setValue(direction);

    Animated.spring(motion, {
      toValue: 0,
      tension: 120,
      friction: 12,
      useNativeDriver: true,
    }).start();

    previousRankRef.current = rank;
  }, [rank, motion]);

  const playerColor = resolveStoredPlayerColor(entry.color, rank);
  const accent = getPlayerAccentColor(playerColor);
  const isActive = entry.id === activePlayerId;

  return (
    <Animated.View
      style={{
        transform: [
          {
            translateY: motion.interpolate({
              inputRange: [-1, 0, 1],
              outputRange: [-10, 0, 10],
            }),
          },
          {
            scale: motion.interpolate({
              inputRange: [-1, 0, 1],
              outputRange: [1.03, 1, 0.985],
            }),
          },
        ],
      }}
    >
      <View
        accessible
        accessibilityLabel={`${entry.name}${isActive ? ', current turn' : ''}: ${entry.totalPrestige}${
          targetPrestige !== null ? ` of ${targetPrestige}` : ''
        } prestige, ${conceded ? 'conceded' : `score ${entry.score}`}`}
        style={[
          styles.playerPill,
          {
            opacity: conceded ? 0.42 : isActive ? 1 : 0.76,
            borderColor: withAlpha(accent, isActive ? 0.62 : 0.3),
            backgroundColor: UI.card,
          },
          isActive ? glowStyle(withAlpha(accent, 0.95), 0.3, 10, 10) : null,
        ]}
      >
        <View
          style={[
            styles.playerPillMarker,
            {
              borderColor: withAlpha(accent, isActive ? 0.8 : 0.45),
              backgroundColor: withAlpha(accent, isActive ? 0.2 : 0.08),
            },
          ]}
        >
          <Image
            accessible={false}
            source={PLAYER_SHIP_ICONS[playerColor]}
            resizeMode="contain"
            style={styles.playerPillShip}
          />
        </View>
        <View style={styles.playerPillBody}>
          <Text
            style={[styles.playerPillName, isActive && { color: accent }]}
            numberOfLines={1}
          >
            {entry.name}
          </Text>

          <View style={styles.playerPillMetrics}>
            <Text style={styles.metricChip}>
              <Text style={styles.metricValueText}>{entry.totalPrestige}</Text>
              <Text style={styles.metricChipText}>
                {targetPrestige !== null ? `/${targetPrestige}` : ''} prestige
              </Text>
            </Text>
          </View>
          <Text style={styles.metricChipText}>
            {conceded ? 'Conceded' : `Score ${entry.score}`}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}
