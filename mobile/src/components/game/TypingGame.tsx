// Shared screen for the "type the answer" games (Flags, Capitals).
// Game rules come from the website hooks (useFlagGameState / useCapitalsGameState / useAscensionState).
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { memo, useCallback, useEffect, useEffectEvent, useRef, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native'
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useMistakesAddedSince } from '@shared/hooks/useMistakesAddedSince'
import { matchKnownAnswer } from '@shared/utils/answerLexicon'
import { getMissingFlagMask } from '@shared/utils/missingFlag'

import { announce } from '@/a11y'
import { setupGameRecord } from '@/account/history'
import { ANSWER_KEYBOARD_PROPS, useClearedAnswerGuard } from '@/components/game/answerInput'
import { GameHud } from '@/components/game/GameHud'
import { MistakesNudge } from '@/components/game/MistakesNudge'
import { ResultsSheet, type SaveConfig } from '@/components/game/ResultsSheet'
import { Kicker, ScreenTitle } from '@/components/flight'
import { Text, Touchable } from '@/components/ui'
import { getFlag } from '@/flags'
import { useKeyboardVisible, useVisibleHeight } from '@/hooks/useKeyboardVisible'
import { getGame, useDifficultyColors } from '@/games'
import { clean } from '@/i18n'
import { RoomHudPill, Standings, useReportFound, type RoomPlay } from '@/multiplayer/RoomPlay'
import { navigate } from '@/shims/react-router-dom'
import { fonts, makeStyles, radius, space, useColors } from '@/theme'

type GameState = any
type Feature = { properties: Record<string, any> }

export type TypingGameConfig = {
  // Game id (header emblem, title and flight code)
  game: string
  // Shared code identifiers (scores, share texts)
  gameType: string
  scoreGameType: string
  accent: string
  promptKey: string
  placeholderKey: string
  shareDetailsKey: string
  // Every accepted answer for the target, used to auto-submit while typing
  acceptedAnswers: (feature: Feature) => string[]
  // Answer shown once revealed
  answerLabel: (feature: Feature, lang: string) => string
  // Extra clue under the flag (e.g. the country name in Capitals)
  clue?: (feature: Feature, lang: string) => string
  missingFlag?: boolean
}

// The hidden third of the flag, on the axis chosen for this flag (see getMissingFlagMask).
function missingBandPosition(iso: string | null | undefined) {
  const { axis, band } = getMissingFlagMask(iso)
  const offset = `${band * 33.3333}%` as const
  return axis === 'v'
    ? { top: 0, bottom: 0, left: offset, width: '33.3333%', borderLeftWidth: 1, borderRightWidth: 1 } as const
    : { left: 0, right: 0, top: offset, height: '33.3333%', borderTopWidth: 1, borderBottomWidth: 1 } as const
}

export function formatDuration(ms: number) {
  const totalSeconds = Math.floor(ms / 1000)
  return `${Math.floor(totalSeconds / 60)}m${String(totalSeconds % 60).padStart(2, '0')}s`
}

export function TypingGame({
  config,
  state,
  difficulty,
  continent,
  isTraining,
  ascension,
  play,
  practice = false,
}: {
  config: TypingGameConfig
  state: GameState
  difficulty: string | null
  continent: string | null
  isTraining: boolean
  ascension: { presetName: string | null } | null
  play?: RoomPlay
  practice?: boolean
}) {
  const colors = useColors()
  const styles = useStyles()
  const difficultyColors = useDifficultyColors()
  const { t, i18n } = useTranslation()
  const insets = useSafeAreaInsets()
  const inputRef = useRef<TextInput>(null)
  const {
    targetCountry,
    score,
    timer,
    stats,
    isGameOver,
    displayTimer,
    inputValue,
    setInputValue,
    handleSubmit,
    revealedName,
    seeCountry,
    restartGame,
    currentPhase,
    phaseCountRemaining,
    totalPhaseCount,
    phaseStats,
  } = state

  const mistakesAdded = useMistakesAddedSince(config.gameType, isGameOver, !play && !practice) as number

  // Submit as soon as the typed text matches an accepted answer, like the website.
  const shouldAutoSubmit = Boolean(
    inputValue.trim() &&
      targetCountry &&
      !revealedName &&
      !isGameOver &&
      matchKnownAnswer(inputValue, config.acceptedAnswers(targetCountry), { whileTyping: true })
  )
  // Stable identity so AnswerInput skips the timer's re-renders
  const handleSubmitRef = useRef(handleSubmit)
  useEffect(() => {
    handleSubmitRef.current = handleSubmit
  })
  const submitAnswer = useCallback(() => handleSubmitRef.current(), [])
  const changeAnswer = useClearedAnswerGuard(inputValue, setInputValue)
  const autoSubmit = useEffectEvent(() => handleSubmit())
  useEffect(() => {
    if (shouldAutoSubmit) autoSubmit()
  }, [shouldAutoSubmit])

  useReportFound(play, stats.found)
  useEffect(() => {
    if (isGameOver) play?.finish({ weightedScore: score, countriesSolved: stats.found, attempts: stats.totalErrors ?? 0, elapsedTime: timer })
  }, [isGameOver, play, score, stats, timer])

  // Spoken: a found country, or the answer once revealed
  const lastFound = useRef(stats.found)
  useEffect(() => {
    if (stats.found > lastFound.current) announce(t('mobile.a11y.correct'))
    lastFound.current = stats.found
  }, [stats.found, t])
  useEffect(() => {
    if (revealedName && targetCountry) announce(t('mobile.a11y.wrong_answer', { answer: config.answerLabel(targetCountry, i18n.language) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealedName])

  // Keep the keyboard up from one country to the next
  useEffect(() => {
    if (targetCountry && !revealedName && !isGameOver) inputRef.current?.focus()
  }, [targetCountry, revealedName, isGameOver])

  // useAscensionState doesn't expose targetCountryISO
  const targetCountryISO: string | null = targetCountry?.properties?.ISO_A2 ?? null
  const flag = getFlag(targetCountryISO)
  const progress = stats.total ? (stats.found + stats.skipped) / stats.total : 0
  const remaining = stats.total - stats.found - stats.skipped
  const phaseColor = currentPhase ? difficultyColors[currentPhase] : null
  const locked = !!revealedName || isGameOver
  // While typing, everything must fit between the top bar and the keyboard: tighter spacing,
  // and the flag takes whatever height is left.
  const typing = useKeyboardVisible()
  const visibleHeight = useVisibleHeight()
  const gap = typing ? space.md : space.xl
  // The board header (close, strip, progress) sits above the scroll area
  const paddingTop = space.md
  const hudHeight = insets.top + 150
  // The keyboard covers the home indicator: no bottom inset under the input while typing.
  const inputBarPadding = typing ? space.md : Math.max(insets.bottom, space.md)
  const inputBarHeight = 52 + space.md + inputBarPadding
  const otherBlocks =
    (currentPhase ? 16 + gap : 0) + // phase row
    (config.clue ? 56 : 16) + gap + // question (+ country name)
    (revealedName ? 40 + gap : 0) // revealed answer
  const flagHeight = Math.min(
    280,
    Math.max(60, visibleHeight - inputBarHeight - hudHeight - paddingTop - space.md - otherBlocks)
  )

  const question = (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      <Kicker>{t(config.promptKey)}</Kicker>
      {config.clue && targetCountry && (
        <Animated.View key={targetCountryISO} entering={FadeIn.duration(220)}>
          <ScreenTitle size={36} numberOfLines={2} adjustsFontSizeToFit style={{ textAlign: 'center' }}>
            {config.clue(targetCountry, i18n.language)}
          </ScreenTitle>
        </Animated.View>
      )}
    </View>
  )

  const save: SaveConfig | null = isTraining || play
    ? null
    : ascension
      ? ascension.presetName
        ? { kind: 'ascension', gameType: config.gameType, presetName: ascension.presetName, timer, stats, phaseStats }
        : null
      : { kind: 'standard', gameType: config.scoreGameType, difficulty: (difficulty ?? continent)!, elapsedTime: timer, continent }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {!isGameOver && (
        <GameHud
          game={config.game}
          title={t(getGame(config.game)?.titleKey ?? '')}
          onQuit={play?.exit}
          right={play ? <RoomHudPill code={play.room.id} gameIndex={play.room.gameIndex} /> : undefined}
          cells={[
            { label: t('mobile.game.found').toLocaleUpperCase(), value: `${stats.found}/${stats.total}`, color: colors.gold },
            ...(isTraining ? [] : [{ label: t('mobile.game.score').toLocaleUpperCase(), value: String(score) }]),
            { label: t('mobile.game.time').toLocaleUpperCase(), value: displayTimer, color: colors.accent },
          ]}
          progress={progress}
          progressLabel={`${stats.found}/${stats.total} ${t('mobile.game.found')} · ${remaining} ${t('mobile.game.remaining')}`}
        />
      )}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView
          keyboardShouldPersistTaps="always"
          contentContainerStyle={[styles.content, { paddingTop, gap }, typing && { paddingBottom: space.md }]}>
          {currentPhase && (
            <View style={styles.row}>
              <Text variant="label" color={phaseColor ?? colors.textMuted}>
                {t('mobile.game.phase')} · {t(`difficulties.${currentPhase}`)}
              </Text>
              <Text variant="caption">
                {phaseCountRemaining}/{totalPhaseCount} {t('mobile.game.remaining')}
              </Text>
            </View>
          )}

          {/* Capitals: the country name comes first, the keyboard would hide it under the flag */}
          {config.clue && question}

          {targetCountry && (
            <Animated.View
              key={targetCountryISO ?? targetCountry.properties.ADMIN}
              entering={ZoomIn.springify().dampingRatio(0.7)}
              style={[styles.flagCard, typing && { width: flagHeight * 1.5, height: flagHeight, padding: space.sm }]}>
              {flag ? (
                <View style={styles.flagWrap}>
                  <Image
                    source={flag}
                    contentFit="contain"
                    style={styles.flag}
                    accessible={!config.clue}
                    accessibilityLabel={
                      config.clue
                        ? ''
                        : revealedName
                          ? t('mobile.a11y.flag_of', { name: config.answerLabel(targetCountry, i18n.language) })
                          : t('mobile.a11y.flag_to_identify')
                    }
                  />
                  {config.missingFlag && !revealedName && <View style={[styles.missingBand, missingBandPosition(targetCountryISO)]} accessibilityLabel={t('games.missing_flag.missing_part')} />}
                </View>
              ) : (
                <MaterialCommunityIcons name="flag-outline" size={64} color={colors.textFaint} />
              )}
            </Animated.View>
          )}

          {!config.clue && question}

          {revealedName && targetCountry && (
            <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.reveal}>
              <MaterialCommunityIcons name="eye-outline" size={18} color={colors.warning} />
              <Text variant="heading" color={colors.warning}>
                {config.answerLabel(targetCountry, i18n.language)}
              </Text>
            </Animated.View>
          )}
        </ScrollView>

        {!isGameOver && (
          <View style={[styles.inputBar, { paddingBottom: inputBarPadding }]}>
            <AnswerInput
              ref={inputRef}
              value={inputValue}
              onChangeText={changeAnswer}
              onSubmit={submitAnswer}
              placeholder={t(config.placeholderKey)}
            />
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={t('mobile.game.reveal')}
              onPress={seeCountry}
              disabled={locked}
              style={[styles.iconButton, locked && { opacity: 0.4 }]}>
              <MaterialCommunityIcons name="eye-outline" size={22} color={colors.text} />
            </Touchable>
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={clean(t('buttons.validate'))}
              onPress={() => handleSubmit()}
              disabled={locked || !inputValue.trim()}
              style={[styles.iconButton, { backgroundColor: config.accent, borderColor: config.accent }, (locked || !inputValue.trim()) && { opacity: 0.4 }]}>
              <MaterialCommunityIcons name="arrow-right" size={22} color={colors.bg} />
            </Touchable>
          </View>
        )}
      </KeyboardAvoidingView>

      {isGameOver && (
        <ResultsSheet
          score={score}
          game={config.game}
          ticketNote={[difficulty ? t(`difficulties.${difficulty}`) : null, continent ? t(`continents.${continent}`) : null].filter(Boolean).join(' · ') || undefined}
          accent={config.accent}
          stats={[
            { label: t('labels.countries_found'), value: `${stats.found}/${stats.total}`, color: colors.success },
            { label: t('mobile.game.time'), value: formatDuration(timer) },
            { label: clean(t('stats.first_try')), value: String(stats.foundFirstTry ?? 0) },
          ]}
          save={save}
          record={setupGameRecord({
            gameType: config.gameType,
            isTraining,
            roomCode: play?.room.id,
            isAscension: !!ascension,
            presetName: ascension?.presetName,
            difficulty,
            continent,
            score,
            stats,
            timer,
          })}
          share={
            play || practice
              ? null
              : {
                  gameType: config.scoreGameType,
                  difficulty: difficulty ?? continent ?? ascension?.presetName,
                  details: t(config.shareDetailsKey, { found: stats.found, total: stats.total, time: formatDuration(timer) }),
                }
          }
          onReplay={play || practice ? undefined : restartGame}
          onHome={play?.exit ?? (practice ? () => router.replace('/mistakes') : () => navigate('/'))}
          homeLabel={play ? t('mobile.multi.back_to_room') : practice ? t('mistakes.back') : undefined}>
          {play && <Standings code={play.room.id} gameIndex={play.room.gameIndex} />}
          <MistakesNudge mode={config.gameType} count={mistakesAdded} />
        </ResultsSheet>
      )}
    </View>
  )
}

// Memoized: the game timer re-renders the screen every 100 ms, and re-rendering a controlled
// TextInput that often makes Android keyboards drop keystrokes (backspace stops working).
// Never disabled while a game runs, not even while a flag is revealed: on Android, enabling the
// field again restarts the keyboard's session as focus() reopens it, and Gboard sometimes stays
// on the old session. Letters still reach the field but Gboard believes it is empty, so
// Backspace erases nothing until the keyboard is closed. Text typed during a reveal is simply
// cleared with the next country, and handleSubmit ignores submits while revealed.
const AnswerInput = memo(function AnswerInput({
  ref,
  value,
  onChangeText,
  onSubmit,
  placeholder,
}: {
  ref: Ref<TextInput>
  value: string
  onChangeText: (value: string) => void
  onSubmit: () => void
  placeholder: string
}) {
  const colors = useColors()
  const styles = useStyles()
  return (
    <TextInput
      ref={ref}
      value={value}
      onChangeText={onChangeText}
      onSubmitEditing={onSubmit}
      submitBehavior="submit"
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      {...ANSWER_KEYBOARD_PROPS}
      autoCorrect={false}
      spellCheck={false}
      autoComplete="off"
      returnKeyType="send"
      style={styles.input}
    />
  )
})

const useStyles = makeStyles((colors) => ({
  content: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.xl },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  flagCard: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 420,
    aspectRatio: 3 / 2,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.lg,
  },
  flagWrap: { width: '100%', height: '100%' },
  flag: { width: '100%', height: '100%' },
  missingBand: { position: 'absolute', backgroundColor: colors.stub, borderColor: colors.textFaint },
  reveal: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    alignSelf: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: `${colors.warning}1A`,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    color: colors.text,
    fontFamily: fonts.bodyMedium,
    fontSize: 17,
  },
  iconButton: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceHigh,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
}))
