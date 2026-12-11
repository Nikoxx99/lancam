import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useLanguage } from '../language';
import { color, radius, size, space, type, useLayout } from '../theme';
import type { IconName } from './Buttons';

/**
 * Options panel: a bottom sheet in portrait, a side panel in landscape so the viewfinder stays
 * visible while you pick.
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t, language } = useLanguage();
  const { landscape, insets, height } = useLayout();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      supportedOrientations={['portrait', 'landscape', 'landscape-left', 'landscape-right']}
    >
      <View accessibilityLanguage={language} style={[styles.backdrop, landscape ? styles.backdropSide : styles.backdropBottom]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t.close} />
        <View
          style={[
            styles.panel,
            landscape
              ? [
                  styles.side,
                  {
                    paddingTop: insets.top + space.lg,
                    paddingRight: insets.right + space.lg,
                    paddingBottom: insets.bottom + space.lg,
                  },
                ]
              : [styles.bottom, { paddingBottom: insets.bottom + space.lg, maxHeight: height * 0.75 }],
          ]}
        >
          {!landscape ? <View style={styles.grabber} /> : null}
          <View style={styles.header}>
            <Text style={type.title}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.close}
              onPress={onClose}
              hitSlop={10}
              style={styles.close}
            >
              <Ionicons name="close" size={18} color={color.textSecondary} />
            </Pressable>
          </View>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** A selectable row: icon, title, optional detail, and a check when selected. */
export function OptionRow({
  icon,
  title,
  detail,
  selected,
  disabled,
  onPress,
}: {
  icon?: IconName;
  title: string;
  detail?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed, disabled && styles.rowDisabled]}
    >
      {icon ? (
        <View style={[styles.rowIcon, selected && styles.rowIconSelected]}>
          <Ionicons name={icon} size={18} color={selected ? color.onAccent : color.text} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text style={type.headline}>{title}</Text>
        {detail ? <Text style={type.footnote}>{detail}</Text> : null}
      </View>
      {selected ? <Ionicons name="checkmark" size={22} color={color.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: color.scrim },
  backdropBottom: { justifyContent: 'flex-end' },
  backdropSide: { flexDirection: 'row', justifyContent: 'flex-end' },
  panel: { backgroundColor: color.surface, gap: space.md },
  bottom: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: space.sm,
    paddingHorizontal: space.lg,
  },
  side: {
    width: 400,
    maxWidth: '95%',
    height: '100%',
    paddingLeft: space.lg,
    borderTopLeftRadius: radius.xl,
    borderBottomLeftRadius: radius.xl,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: color.controlPressed },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: size.control },
  close: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.control,
  },
  content: { gap: space.xxs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: size.row,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.md,
  },
  rowPressed: { backgroundColor: color.control },
  rowDisabled: { opacity: 0.35 },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm + 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.control,
  },
  rowIconSelected: { backgroundColor: color.accent },
  rowText: { flex: 1, gap: space.xxs },
});
