import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useOptionalSafeAreaInsets } from '../hooks/useOptionalSafeAreaInsets';
import { feedActions, useCommentVideoId } from '../store/videoFeedStore';

/**
 * ASSUMPTION: Comment items are not specified in the prompt's data model.
 * Lazily mounting this Modal only when `commentVideoId !== null` keeps the feed tree
 * clean while closed and isolates modal open/close transitions from the FlatList.
 * On iOS, React Native `<Modal>` renders in a separate window portal above the notch/Dynamic Island,
 * so explicit `SafeAreaInsetsContext` padding is required to avoid clipping header controls.
 * In production, opening the modal triggers a paginated comments fetch keyed by `commentVideoId`.
 */
function CommentsModalImpl() {
  const commentVideoId = useCommentVideoId();
  const insets = useOptionalSafeAreaInsets();
  if (commentVideoId === null) {
    return null;
  }

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={feedActions.closeComments}
    >
      <View
        testID="comments-modal"
        style={[
          styles.container,
          {
            paddingTop: insets.top + 20,
            paddingBottom: insets.bottom + 24,
            paddingLeft: insets.left + 24,
            paddingRight: insets.right + 24,
          },
        ]}
      >
        <Text style={styles.heading}>Comments for {commentVideoId}</Text>
        <Text style={styles.placeholder}>
          Comments are loaded on demand when this sheet opens.
        </Text>
        <Pressable
          testID="comments-close-btn"
          onPress={feedActions.closeComments}
          accessibilityRole="button"
          accessibilityLabel="Close comments"
          style={styles.closeButton}
        >
          <Text style={styles.closeText}>Close</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

export const CommentsModal = React.memo(CommentsModalImpl);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  heading: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 12,
    color: '#f8fafc',
  },
  placeholder: {
    fontSize: 14,
    color: '#94a3b8',
    marginBottom: 24,
  },
  closeButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#2563eb',
  },
  closeText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
});
