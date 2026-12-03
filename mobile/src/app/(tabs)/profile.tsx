// Profile tab: sign in or create an account (shared with the website), then the account itself.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { router, useIsFocused } from 'expo-router'
import { openBrowserAsync } from 'expo-web-browser'
import { useEffect, useRef, useState, type Ref } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, TextInput, View, type TextInputProps } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  accountErrorKey,
  changeAccountPassword,
  chooseUsername,
  deleteAccount,
  resetPassword,
  signIn,
  signOut,
  signUp,
  USERNAME_MAX,
} from '@shared/utils/account'
import {
  recoverUsernameAccount,
  rotateUsernameRecoveryCode,
  signInWithUsername,
  signUpWithUsername,
  usernameAccountAvailable,
} from '@shared/utils/usernameAccount'
import { useDecoration } from '@shared/hooks/useDecoration'
import { useFriendships } from '@shared/hooks/usePlayerProfile'
import { useUsernameEmailLink } from '@shared/hooks/useUsernameEmailLink'
import { decorationStyle } from '@shared/utils/decorations'
import { LEGAL_PATHS } from '@shared/legal/legalInfo'

import { auth, useAccount, type Account } from '@/account/auth'
import { reauthenticateWithGoogle, signInWithGoogle } from '@/account/google'
import { API_ORIGIN, legalUrl } from '@/links'
import { DecorationPicker } from '@/components/profile/DecorationPicker'
import { FlagCollection } from '@/components/profile/FlagCollection'
import { MistakesLink } from '@/components/profile/MistakesLink'
import { ScrollCollection } from '@/components/profile/ScrollCollection'
import { Kicker, ScreenTitle } from '@/components/flight'
import { LevelBar } from '@/components/profile/LevelBar'
import { Avatar, ProfileBody } from '@/components/profile/ProfileSections'
import { TitleChip } from '@/components/TitleChip'
import { CollapsibleSection } from '@/components/CollapsibleSection'
import { Button, Pill, Segmented, Text, Touchable } from '@/components/ui'
import { forgetDevice, useDailyReminder, useWebPushPermission } from '@/notifications/push'
import { fonts, makeStyles, radius, space, useColors, useThemePreference, type ThemePreference } from '@/theme'

// This device stops receiving the account's invite notifications.
const signOutDevice = () => forgetDevice().then(() => signOut(auth))

type Mode = 'signin' | 'signup'
type AuthMethod = 'email' | 'username'

const openLegal = (path: string) => openBrowserAsync(legalUrl(path)).catch(() => {})

// Shown wherever an account gets created (email form, or username choice after a first Google sign-in).
function SignupNotice() {
  const colors = useColors()
  const link = (path: string) => <Text variant="caption" color={colors.accent} onPress={() => openLegal(path)} />
  return (
    <Text variant="caption">
      <Trans i18nKey="legal.signup_notice" components={{ terms: link(LEGAL_PATHS.terms), privacy: link(LEGAL_PATHS.privacy) }} />
    </Text>
  )
}

// Privacy policy, terms, legal notice and account deletion, on the website.
function LegalLinks() {
  const styles = useStyles()
  const { t } = useTranslation()
  const pages = [
    [LEGAL_PATHS.privacy, 'legal.privacy'],
    [LEGAL_PATHS.terms, 'legal.terms'],
    [LEGAL_PATHS.legal, 'legal.legal'],
  ]
  return (
    <View style={styles.legalLinks}>
      {pages.map(([path, key]) => (
        <Touchable key={path} accessibilityRole="link" onPress={() => openLegal(path)} style={{ padding: space.xs }}>
          <Text variant="caption">{t(key)}</Text>
        </Touchable>
      ))}
    </View>
  )
}

function Field({ label, hint, passwordToggle, inputRef, ...props }: TextInputProps & {
  label: string
  hint?: string
  passwordToggle?: boolean
  inputRef?: Ref<TextInput>
}) {
  const styles = useStyles()
  const colors = useColors()
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  const input = (
    <TextInput
      ref={inputRef}
      accessibilityLabel={label}
      placeholderTextColor={colors.textMuted}
      autoCorrect={false}
      secureTextEntry={passwordToggle && !visible}
      style={[styles.input, passwordToggle && styles.passwordInput]}
      {...props}
    />
  )
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="label">{label}</Text>
      {passwordToggle ? (
        <View>
          {input}
          <Touchable
            accessibilityRole="button"
            accessibilityLabel={t(visible ? 'account.hide_password' : 'account.show_password')}
            style={styles.passwordToggle}
            onPress={() => setVisible((value) => !value)}>
            <MaterialCommunityIcons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.textMuted} />
          </Touchable>
        </View>
      ) : input}
      {hint ? <Text variant="caption">{hint}</Text> : null}
    </View>
  )
}

function Message({ text, kind }: { text: string; kind: 'error' | 'notice' }) {
  const styles = useStyles()
  const colors = useColors()
  const color = kind === 'error' ? colors.danger : colors.accent
  return (
    <View style={[styles.message, { backgroundColor: `${color}1F` }]}>
      <Text variant="caption" color={color}>
        {text}
      </Text>
    </View>
  )
}

// Only where Google sign-in is available (web and Android builds, see account/google.ts).
function GoogleButton({ disabled, onError }: { disabled: boolean; onError: (key: string | null) => void }) {
  const styles = useStyles()
  const colors = useColors()
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)
  if (!signInWithGoogle) return null
  const signIn = signInWithGoogle

  const onPress = async () => {
    setPending(true)
    onError(null)
    try {
      await signIn(auth)
    } catch (err) {
      const key = accountErrorKey(err)
      if (key !== 'cancelled') onError(key)
      setPending(false)
    }
  }

  return (
    <>
      <Button
        label={t('account.google')}
        variant="secondary"
        onPress={onPress}
        disabled={disabled}
        loading={pending}
        icon={<MaterialCommunityIcons name="google" size={20} color={colors.text} />}
      />
      <View style={styles.divider}>
        <View style={styles.dividerLine} />
        <Text variant="caption">{t('account.or')}</Text>
        <View style={styles.dividerLine} />
      </View>
    </>
  )
}

function RecoveryCode({ code, onSaved }: { code: string; onSaved: () => void }) {
  const styles = useStyles()
  const { t } = useTranslation()
  return (
    <>
      <Text variant="heading" accessibilityRole="header">{t('account.recovery_title')}</Text>
      <Text variant="caption">{t('account.recovery_save_hint')}</Text>
      <Text selectable style={styles.recoveryCode}>{code}</Text>
      <Button label={t('account.recovery_saved')} onPress={onSaved} />
    </>
  )
}

function AuthForm() {
  const styles = useStyles()
  const colors = useColors()
  const { t } = useTranslation()
  const [mode, setMode] = useState<Mode | 'recover'>('signin')
  const [method, setMethod] = useState<AuthMethod>('email')
  const [usernameAvailable, setUsernameAvailable] = useState(false)
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const confirmationInput = useRef<TextInput>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [recoveryCode, setRecoveryCode] = useState('')
  const [issuedCode, setIssuedCode] = useState('')

  useEffect(() => {
    let active = true
    usernameAccountAvailable(API_ORIGIN).then((available: boolean) => {
      if (active) setUsernameAvailable(available)
    }).catch(() => {})
    return () => { active = false }
  }, [])

  const resetFormMessages = () => {
    setPassword('')
    setConfirmation('')
    setRecoveryCode('')
    setIdentifier('')
    setError(null)
    setNotice(null)
  }

  const switchMode = (next: Mode | 'recover') => {
    setMode(next)
    resetFormMessages()
  }

  const signingUp = mode === 'signup'
  const recovering = mode === 'recover'
  const usingUsername = method === 'username'
  const newPassword = signingUp || recovering
  const recoveringPending = recovering && submitting
  const visibleError = error === 'password_mismatch' && password === confirmation ? null : error
  // Sign-in with a single "email or username" field when username accounts exist.
  const combinedLogin = !signingUp && !recovering && usernameAvailable
  const showUsername = !combinedLogin && (signingUp || recovering || usingUsername)
  const showEmail = !combinedLogin && !recovering && !usingUsername
  const canSubmit = password !== '' &&
    (!combinedLogin || identifier.trim() !== '') &&
    (!showUsername || username.trim() !== '') &&
    (!showEmail || email.trim() !== '') &&
    (!recovering || recoveryCode.trim() !== '') &&
    (!signingUp || confirmation !== '')

  const onSubmit = async () => {
    if (submitting || !canSubmit) return
    setNotice(null)
    if (signingUp && password !== confirmation) {
      setError('password_mismatch')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      if (recovering) {
        const code = await recoverUsernameAccount({ username, password, recoveryCode, apiOrigin: API_ORIGIN })
        resetFormMessages()
        setIssuedCode(code)
        setSubmitting(false)
      } else if (signingUp && usingUsername) {
        const code = await signUpWithUsername({ username, password, apiOrigin: API_ORIGIN })
        resetFormMessages()
        setIssuedCode(code)
        setSubmitting(false)
      } else if (signingUp) {
        await signUp(auth, { email, password, username })
      } else if (combinedLogin) {
        // Usernames can't contain '@' (usernameRules), so the identifier routes unambiguously.
        if (identifier.includes('@')) await signIn(auth, { email: identifier, password })
        else await signInWithUsername(auth, { username: identifier, password, apiOrigin: API_ORIGIN })
      } else if (usingUsername) {
        await signInWithUsername(auth, { username, password, apiOrigin: API_ORIGIN })
      } else {
        await signIn(auth, { email, password })
      }
    } catch (err) {
      setError(accountErrorKey(err))
      setSubmitting(false)
    }
  }

  const onForgot = async () => {
    if (submitting) return
    const loginId = (combinedLogin ? identifier : email).trim()
    // A username (no '@') has no email to reset: it goes through the recovery code instead.
    if (usernameAvailable && loginId && !loginId.includes('@')) {
      setUsername(loginId)
      switchMode('recover')
      return
    }
    setSubmitting(true)
    setError(null)
    setNotice(null)
    try {
      await resetPassword(auth, loginId)
      setNotice(t('account.reset_sent', { email: loginId }))
    } catch (err) {
      setError(accountErrorKey(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (issuedCode) {
    return (
      <View style={styles.card}>
        <RecoveryCode code={issuedCode} onSaved={() => {
          setIssuedCode('')
          switchMode('signin')
        }} />
      </View>
    )
  }

  return (
    <View style={styles.card}>
      {mode === 'recover' ? (
        <>
          <Text variant="heading" accessibilityRole="header">{t('account.recover_title')}</Text>
          <Text variant="caption">{t('account.recovery_wait_hint')}</Text>
        </>
      ) : (
        <>
          <Segmented<Mode>
            value={mode}
            onChange={(next) => {
              if (!submitting && next !== mode) switchMode(next)
            }}
            options={[
              { value: 'signin', label: t('account.signin_tab') },
              { value: 'signup', label: t('account.signup_tab') },
            ]}
          />
          <Text variant="caption">{t(`account.${mode}_intro`)}</Text>
          <GoogleButton disabled={submitting} onError={setError} />
          {usernameAvailable && signingUp && (
            <Segmented<AuthMethod>
              value={method}
              options={[
                { value: 'email', label: t('account.method_email') },
                { value: 'username', label: t('account.method_username') },
              ]}
              onChange={(next) => {
                if (submitting || next === method) return
                setMethod(next)
                resetFormMessages()
              }}
            />
          )}
        </>
      )}

      {combinedLogin && (
        <Field
          label={t('account.identifier')}
          value={identifier}
          onChangeText={setIdentifier}
          placeholder={t('account.identifier_placeholder')}
          autoCapitalize="none"
          autoComplete="username"
          textContentType="username"
        />
      )}
      {showUsername && (
        <Field
          label={t('account.username')}
          hint={signingUp ? t('account.username_hint') : undefined}
          value={username}
          onChangeText={setUsername}
          placeholder={t('account.username_placeholder')}
          maxLength={USERNAME_MAX}
          autoCapitalize="none"
          autoComplete={signingUp ? 'username-new' : 'username'}
          textContentType={recovering || usingUsername ? 'username' : 'nickname'}
        />
      )}
      {showEmail && (
        <Field
          label={t('account.email')}
          value={email}
          onChangeText={setEmail}
          placeholder={t('account.email_placeholder')}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
        />
      )}
      {recovering && (
        <Field
          label={t('account.recovery_code')}
          value={recoveryCode}
          onChangeText={setRecoveryCode}
          autoCapitalize="none"
          autoComplete="off"
          textContentType="none"
          maxLength={128}
        />
      )}
      <Field
        key={`${mode}-${method}`}
        label={t('account.password')}
        value={password}
        onChangeText={setPassword}
        placeholder={signingUp && !usingUsername ? t('account.password_placeholder') : undefined}
        hint={recovering || (signingUp && usingUsername) ? t('account.username_password_hint') : undefined}
        passwordToggle
        autoCapitalize="none"
        autoComplete={newPassword ? 'new-password' : 'current-password'}
        textContentType={newPassword ? 'newPassword' : 'password'}
        returnKeyType={signingUp ? 'next' : 'go'}
        submitBehavior={signingUp ? 'submit' : undefined}
        onSubmitEditing={signingUp ? () => confirmationInput.current?.focus() : onSubmit}
      />
      {signingUp && (
        <Field
          key={`confirmation-${method}`}
          inputRef={confirmationInput}
          label={t('account.confirm_password')}
          value={confirmation}
          onChangeText={setConfirmation}
          passwordToggle
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={onSubmit}
        />
      )}

      {visibleError && <Message kind="error" text={t(`account.errors.${visibleError}`)} />}
      {notice && <Message kind="notice" text={notice} />}
      {signingUp && <SignupNotice />}

      <Button
        label={t(recoveringPending ? 'account.recovery_pending' : recovering ? 'account.recover_submit' : signingUp ? 'account.signup' : 'account.signin')}
        onPress={onSubmit}
        loading={submitting}
        disabled={!canSubmit}
      />
      {recoveringPending && (
        <Text variant="caption" accessibilityLiveRegion="polite" style={styles.recoveryStatus}>
          {t('account.recovery_pending')}
        </Text>
      )}
      {mode === 'signin' && (
        <Touchable accessibilityRole="button" disabled={submitting} onPress={onForgot} style={styles.link}>
          <Text variant="bodyStrong" color={colors.accent} style={{ fontSize: 14 }}>
            {t('account.forgot')}
          </Text>
        </Touchable>
      )}
      {recovering && (
        <Button label={t('account.back_to_signin')} variant="ghost" disabled={submitting} onPress={() => switchMode('signin')} />
      )}
    </View>
  )
}

// Google's name, trimmed to what a username allows, as a starting suggestion.
const suggestUsername = () =>
  (auth.currentUser?.displayName ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, USERNAME_MAX)

function ChooseUsername() {
  const styles = useStyles()
  const colors = useColors()
  const { t } = useTranslation()
  const [username, setUsername] = useState(suggestUsername)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const onSubmit = async () => {
    setSubmitting(true)
    setError(null)
    try {
      await chooseUsername(auth, username)
    } catch (err) {
      setError(accountErrorKey(err))
      setSubmitting(false)
    }
  }

  return (
    <View style={styles.card}>
      <Text variant="heading">{t('account.choose_title')}</Text>
      <Text variant="caption">{t('account.choose_intro')}</Text>
      <Field
        label={t('account.username')}
        hint={t('account.username_hint')}
        value={username}
        onChangeText={setUsername}
        placeholder={t('account.username_placeholder')}
        maxLength={USERNAME_MAX}
        autoCapitalize="none"
        returnKeyType="done"
        onSubmitEditing={() => username.trim() && onSubmit()}
      />
      {error && <Message kind="error" text={t(`account.errors.${error}`)} />}
      <SignupNotice />
      <Button label={t('account.choose_submit')} onPress={onSubmit} loading={submitting} disabled={!username.trim()} />
      <Touchable accessibilityRole="button" onPress={signOutDevice} style={styles.link}>
        <Text variant="bodyStrong" color={colors.textMuted} style={{ fontSize: 14 }}>
          {t('account.signout')}
        </Text>
      </Touchable>
    </View>
  )
}

function RecoveryCodeSettings({ username }: { username: string }) {
  const styles = useStyles()
  const { t } = useTranslation()
  const [replacing, setReplacing] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [issuedCode, setIssuedCode] = useState('')

  const close = () => {
    setReplacing(false)
    setPassword('')
    setError(null)
    setIssuedCode('')
  }

  const submit = async () => {
    if (submitting || !password) return
    setSubmitting(true)
    setError(null)
    try {
      setIssuedCode(await rotateUsernameRecoveryCode(auth, { username, password, apiOrigin: API_ORIGIN }))
      setPassword('')
    } catch (err) {
      setError(accountErrorKey(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (!replacing) {
    return (
      <Button label={t('account.recovery_replace')} variant="secondary" onPress={() => setReplacing(true)} />
    )
  }
  return (
    <View style={styles.card}>
      {issuedCode ? <RecoveryCode code={issuedCode} onSaved={close} /> : (
        <>
          <Text variant="caption">{t('account.recovery_replace_intro')}</Text>
          <Field
            label={t('account.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
          {error && <Message kind="error" text={t(`account.errors.${error}`)} />}
          <Button label={t('account.recovery_replace')} onPress={submit} loading={submitting} disabled={!password} />
          <Button label={t('account.cancel')} variant="ghost" onPress={close} disabled={submitting} />
        </>
      )}
    </View>
  )
}

function EmailLinkSettings({ account }: { account: Account }) {
  const { t } = useTranslation()
  const styles = useStyles()
  const link = useUsernameEmailLink(auth, account, API_ORIGIN)
  return (
    <View style={styles.card}>
      <Text variant="heading">{t('account.link_email_title')}</Text>
      {link.linkedEmail ? (
        <Message kind="notice" text={t('account.link_email_linked', { email: link.linkedEmail })} />
      ) : (
        <>
          <Text variant="caption">
            {link.pendingEmail ? t('account.link_email_sent', { email: link.pendingEmail }) : t('account.link_email_intro')}
          </Text>
          {!link.pendingEmail && (
            <Field label={t('account.email')} value={link.email} onChangeText={link.setEmail} keyboardType="email-address"
              autoCapitalize="none" autoComplete="email" textContentType="emailAddress" maxLength={254} />
          )}
          <Field key={link.pendingEmail || 'new-email'} label={t('account.password')} value={link.password}
            onChangeText={link.setPassword} passwordToggle autoCapitalize="none" autoComplete="current-password"
            textContentType="password" returnKeyType="go" onSubmitEditing={link.submit} />
          {link.error && <Message kind="error" text={t(`account.errors.${link.error}`)} />}
          <Button label={t(link.pendingEmail ? 'account.link_email_confirm' : 'account.link_email_send')}
            loading={link.submitting} disabled={!link.canSubmit} onPress={link.submit} />
          {link.pendingEmail && (
            <Button label={t('account.link_email_other')} variant="ghost" disabled={link.submitting} onPress={link.useAnotherEmail} />
          )}
        </>
      )}
    </View>
  )
}

function PasswordSettings({ account }: { account: Account }) {
  const styles = useStyles()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const complete = Boolean(password && newPassword && confirmation)

  const close = () => {
    setOpen(false)
    setPassword('')
    setNewPassword('')
    setConfirmation('')
    setError(null)
  }

  const submit = async () => {
    if (submitting || !complete) return
    if (newPassword !== confirmation) {
      setError('password_mismatch')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await changeAccountPassword(auth, account, { password, newPassword, apiOrigin: API_ORIGIN })
      close()
      setSaved(true)
    } catch (err) {
      setError(accountErrorKey(err))
    } finally {
      setSubmitting(false)
    }
  }

  if (!open) {
    return (
      <>
        <Button label={t('account.change_password')} variant="secondary" onPress={() => { setSaved(false); setOpen(true) }} />
        {saved && <Message kind="notice" text={t('account.password_changed')} />}
      </>
    )
  }

  return (
    <View style={styles.card}>
      {([
        ['current_password', password, setPassword, 'current-password', 'password'],
        ['new_password', newPassword, setNewPassword, 'new-password', 'newPassword'],
        ['confirm_new_password', confirmation, setConfirmation, 'new-password', 'newPassword'],
      ] as const).map(([label, value, setValue, autoComplete, textContentType]) => (
        <Field
          key={label}
          label={t(`account.${label}`)}
          value={value}
          onChangeText={setValue}
          secureTextEntry
          autoCapitalize="none"
          autoComplete={autoComplete}
          textContentType={textContentType}
          editable={!submitting}
        />
      ))}
      {error && <Message kind="error" text={t(`account.errors.${error}`)} />}
      <Button label={t('account.change_password')} onPress={submit} loading={submitting} disabled={!complete} />
      <Button label={t('account.cancel')} variant="ghost" onPress={close} disabled={submitting} />
    </View>
  )
}

function AccountSettings({ account }: { account: Account }) {
  const styles = useStyles()
  const colors = useColors()
  const { t } = useTranslation()
  const [deleting, setDeleting] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const onDelete = async () => {
    setSubmitting(true)
    setError(null)
    try {
      await forgetDevice()
      const proof = account.hasPassword
        ? { password, username: account.usernamePassword ? account.username ?? undefined : undefined }
        : { reauthenticate: reauthenticateWithGoogle }
      await deleteAccount(auth, { ...proof, apiOrigin: API_ORIGIN })
    } catch (err) {
      const key = accountErrorKey(err)
      if (key !== 'cancelled') setError(key)
      setSubmitting(false)
    }
  }

  return (
    <CollapsibleSection id="own.settings" title={t('profile.settings_title')} summary={account.email ?? account.username ?? undefined}>
      <View style={{ gap: space.md }}>
        <View style={styles.card}>
          <View style={{ gap: 2 }}>
            <Text variant="label">{t('account.signed_in_as')}</Text>
            <Text variant="bodyStrong">{account.email ?? account.username}</Text>
          </View>
          <Text variant="caption">{t('account.prefill_hint')}</Text>
          <Button
            label={t('account.signout')}
            variant="secondary"
            onPress={signOutDevice}
            icon={<MaterialCommunityIcons name="logout" size={20} color={colors.text} />}
          />
        </View>

        <NotificationsCard uid={account.uid} />

        {!deleting && account.hasPassword && <PasswordSettings key={account.uid} account={account} />}
        {!deleting && account.usernamePassword && account.username && (
          <>
            <EmailLinkSettings account={account} />
            <RecoveryCodeSettings username={account.username} />
          </>
        )}

        {deleting ? (
          <View style={styles.card}>
            <Text variant="caption">{t(account.hasPassword ? 'account.delete_confirm' : 'account.delete_confirm_google')}</Text>
            {account.hasPassword && (
              <Field
                label={t('account.password')}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
              />
            )}
            {error && <Message kind="error" text={t(`account.errors.${error}`)} />}
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button label={t('account.cancel')} variant="ghost" onPress={() => setDeleting(false)} style={{ flex: 1 }} />
              <Button
                label={t('account.delete_button')}
                variant="danger"
                onPress={onDelete}
                loading={submitting}
                disabled={account.hasPassword && !password}
                style={{ flex: 1, paddingHorizontal: space.md }}
              />
            </View>
          </View>
        ) : (
          <Touchable accessibilityRole="button" onPress={() => setDeleting(true)} style={styles.link}>
            <Text variant="bodyStrong" color={colors.danger} style={{ fontSize: 14 }}>
              {t('account.delete')}
            </Text>
          </Touchable>
        )}
      </View>
    </CollapsibleSection>
  )
}

// Notifications of this device. The web app turns them on here, since Safari asks for the permission only from a tap;
// the daily challenge reminder can be turned off once they're on (the app asks for the permission by itself).
function NotificationsCard({ uid }: { uid: string }) {
  const styles = useStyles()
  const colors = useColors()
  const { t } = useTranslation()
  const { state, enable } = useWebPushPermission(uid)
  const daily = useDailyReminder()
  const [enabling, setEnabling] = useState(false)
  const web = state !== 'unsupported'
  if (!web && daily.enabled === null) return null
  return (
    <View style={styles.card}>
      <Text variant="bodyStrong">{t('mobile.invites.push_title')}</Text>
      {web && <Text variant="caption">{t(`mobile.invites.push_${state}`)}</Text>}
      {state === 'default' && (
        <Button
          label={t('mobile.invites.push_enable')}
          variant="secondary"
          loading={enabling}
          onPress={() => {
            setEnabling(true)
            enable().finally(() => setEnabling(false))
          }}
          icon={<MaterialCommunityIcons name="bell-ring-outline" size={20} color={colors.text} />}
        />
      )}
      {daily.enabled !== null && (
        <View style={styles.switchRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="body">{t('mobile.invites.daily_reminder')}</Text>
            <Text variant="caption">{t('mobile.invites.daily_reminder_hint')}</Text>
          </View>
          <Switch
            value={daily.enabled}
            onValueChange={daily.setEnabled}
            trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
            accessibilityLabel={t('mobile.invites.daily_reminder')}
          />
        </View>
      )}
    </View>
  )
}

function FriendsCard({ count, pending }: { count: number; pending: number }) {
  const styles = useStyles()
  const colors = useColors()
  const { t } = useTranslation()
  return (
    <Touchable accessibilityRole="button" onPress={() => router.push('/friends')} style={[styles.card, styles.friendsCard]}>
      <View style={styles.friendsIcon}>
        <MaterialCommunityIcons name="account-multiple-outline" size={24} color={colors.highlight} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{t('friends.title')}</Text>
        <Text variant="caption">{count > 0 ? t('friends.count', { count }) : t('friends.add_title')}</Text>
      </View>
      {pending > 0 && <Pill label={t('friends.pending_badge', { count: pending })} color={colors.onAccent} background={colors.accent} />}
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textFaint} />
    </Touchable>
  )
}

function Profile({ account, focused }: { account: Account; focused: boolean }) {
  const styles = useStyles()
  const { t, i18n } = useTranslation()
  const friendships = useFriendships(account.uid)
  const username = account.username ?? '?'
  const decoration = useDecoration(account.uid)
  const { nameColor, title } = decorationStyle(decoration)

  return (
    <View style={{ gap: space.xl }}>
      {/* Identity page of the passport: name, member since, level */}
      <View style={styles.passport}>
        <View style={styles.passportBar}>
          <Kicker size={9}>{t('mobile.tabs.profile')}</Kicker>
          <Kicker size={9}>GeoGame</Kicker>
        </View>
        <View style={styles.passportBody}>
          <View style={styles.header}>
            <Avatar username={username} size={72} decoration={decoration} />
            <View style={{ flex: 1, gap: 2 }}>
              <ScreenTitle size={30} numberOfLines={1} adjustsFontSizeToFit color={nameColor ?? undefined}>
                {username}
              </ScreenTitle>
              {title && (
                <View style={{ flexDirection: 'row' }}>
                  <TitleChip title={title} size="md" />
                </View>
              )}
              {account.createdAt && (
                <Text variant="caption">
                  {t('profile.member_since', { date: new Date(account.createdAt).toLocaleDateString(i18n.language, { month: 'long', year: 'numeric' }) })}
                </Text>
              )}
            </View>
          </View>
          <LevelBar uid={account.uid} />
        </View>
      </View>
      <DecorationPicker uid={account.uid} username={username} />
      <FriendsCard count={friendships.friends.length} pending={friendships.incoming.length} />
      <ProfileBody
        uid={account.uid}
        own
        collection={
          <>
            <FlagCollection uid={account.uid} own />
            <ScrollCollection uid={account.uid} own />
            <MistakesLink />
          </>
        }
        friendsCount={friendships.loading ? undefined : friendships.friends.length}
        onSeeHistory={() => router.push({ pathname: '/history', params: { uid: account.uid } })}
      />
      {focused && <AccountSettings account={account} />}
    </View>
  )
}

// Light, dark, or as the phone: applied at once, everywhere, and remembered on this device
function ThemeCard() {
  const styles = useStyles()
  const { t } = useTranslation()
  const [preference, setPreference] = useThemePreference()
  return (
    <View style={[styles.card, { gap: space.md }]}>
      <Text variant="label">{t('mobile.theme.title')}</Text>
      <Segmented<ThemePreference>
        options={[
          { value: 'light', label: t('mobile.theme.light') },
          { value: 'dark', label: t('mobile.theme.dark') },
          { value: 'system', label: t('mobile.theme.system') },
        ]}
        value={preference}
        onChange={setPreference}
      />
    </View>
  )
}

export default function ProfileScreen() {
  const colors = useColors()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const focused = useIsFocused()
  const { loading, account } = useAccount()
  const signedIn = !!account && !account.needsUsername

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingHorizontal: space.lg, paddingBottom: space.xxl * 2, gap: space.xl }}>
        {!signedIn && !loading && (
          <View style={{ gap: space.xs }}>
            <Text variant="title">{t('profile.sign_in_title')}</Text>
            <Text variant="caption">{t('profile.sign_in_pitch')}</Text>
          </View>
        )}
        {loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: space.xxl }} />
        ) : (
          <Animated.View key={!account ? 'form' : account.needsUsername ? 'choose' : 'profile'} entering={FadeIn.duration(200)}>
            {/* Tabs remain mounted when hidden. Drop passwords and recovery codes on blur. */}
            {!account ? (focused && (
              <>
                <AuthForm />
                <MistakesLink hideWhenEmpty />
              </>
            )) : account.needsUsername ? <ChooseUsername /> : <Profile account={account} focused={focused} />}
          </Animated.View>
        )}
        {!loading && <ThemeCard />}
        {!loading && <LegalLinks />}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const useStyles = makeStyles((colors) => ({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  card: { gap: space.lg, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  input: {
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    color: colors.text,
    fontFamily: fonts.bodyMedium,
    fontSize: 16,
  },
  passwordInput: { paddingEnd: 56 },
  passwordToggle: { position: 'absolute', end: 4, top: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  recoveryStatus: { textAlign: 'center' },
  recoveryCode: {
    backgroundColor: colors.bg,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    fontFamily: fonts.mono,
    padding: space.md,
  },
  message: { borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  link: { alignSelf: 'center', paddingVertical: space.sm, paddingHorizontal: space.md },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  passport: { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  passportBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: 8,
    backgroundColor: colors.board,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  passportBody: { gap: space.lg, padding: space.lg },
  friendsCard: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  legalLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.md },
  friendsIcon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: `${colors.highlight}1F`, alignItems: 'center', justifyContent: 'center' },
}))
