import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  AppState,
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { ResizeMode, Video } from "expo-av";
import * as SecureStore from "expo-secure-store";
import {
  createAccount,
  loginAccount,
  requestAccountCode,
  verifyRegistrationCode,
} from "./account.mjs";
import { fetchTodayNews, filterArticlesForDay, getLocalDayKey } from "./news.mjs";

const logo = require("./assets/briefly-logo.png");
const animation = require("./assets/briefly-logo-animation.mp4");
const ACCOUNT_API_URL = process.env.EXPO_PUBLIC_ACCOUNT_API_URL?.trim() || "";
const NEWS_API_URL = process.env.EXPO_PUBLIC_NEWS_API_URL?.trim()
  || "https://fr.euronews.com/rss?format=mrss&level=theme&name=news";
const ACCOUNT_STORAGE_KEY = "briefly.verified-account";

function formattedToday() {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
}

export default function App() {
  const [showIntro, setShowIntro] = useState(true);
  const [animationFailed, setAnimationFailed] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [account, setAccount] = useState(null);
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [accountEmail, setAccountEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [authMode, setAuthMode] = useState("login");
  const [accountStep, setAccountStep] = useState("details");
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [activeTab, setActiveTab] = useState("aujourdhui");
  const [menuVisible, setMenuVisible] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [articles, setArticles] = useState([]);
  const [currentDay, setCurrentDay] = useState(() => getLocalDayKey(new Date()));
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.82)).current;
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const titleOffset = useRef(new Animated.Value(14)).current;
  const currentDayRef = useRef(getLocalDayKey(new Date()));
  const newsRequestRef = useRef(false);

  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(ACCOUNT_STORAGE_KEY)
      .then((value) => {
        if (active && value) {
          const storedAccount = JSON.parse(value);
          if (storedAccount?.id && storedAccount?.email && storedAccount?.name) {
            if (storedAccount.username && storedAccount.sessionToken) {
              setAccount(storedAccount);
            } else {
              setAccountName(storedAccount.name);
              setAccountEmail(storedAccount.email);
              setAuthMode("signup");
              setAccountError("Votre ancien compte doit être mis à jour : vérifiez votre e-mail puis choisissez un nom d’utilisateur et un mot de passe.");
              return SecureStore.deleteItemAsync(ACCOUNT_STORAGE_KEY);
            }
          } else {
            return SecureStore.deleteItemAsync(ACCOUNT_STORAGE_KEY);
          }
        }
      })
      .catch(() => {
        if (active) setAccountError("Impossible de lire la session sécurisée. Réessayez en redémarrant l’application.");
      })
      .finally(() => {
        if (active) setAccountLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadNews = useCallback(async ({ silent = false } = {}) => {
    if (!NEWS_API_URL) {
      setArticles([]);
      setError("");
      return;
    }
    if (newsRequestRef.current) return;

    newsRequestRef.current = true;
    setError("");
    if (!silent) setLoading(true);
    const requestDay = getLocalDayKey(new Date());
    try {
      const fetchedArticles = await fetchTodayNews(NEWS_API_URL);
      if (requestDay === getLocalDayKey(new Date())) setArticles(fetchedArticles);
    } catch (loadError) {
      setError(loadError.message || "Impossible de charger l’actualité pour le moment.");
    } finally {
      newsRequestRef.current = false;
      if (!silent) setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (!active) return;
      setReduceMotion(enabled);
      if (enabled) setShowIntro(false);
    });

    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      (enabled) => {
        setReduceMotion(enabled);
        if (enabled) setShowIntro(false);
      },
    );
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (showIntro && !reduceMotion) {
      Animated.sequence([
        Animated.parallel([
          Animated.timing(logoOpacity, { toValue: 1, duration: 500, useNativeDriver: true }),
          Animated.spring(logoScale, { toValue: 1, friction: 5, useNativeDriver: true }),
        ]),
        Animated.delay(180),
        Animated.parallel([
          Animated.timing(titleOpacity, { toValue: 1, duration: 450, useNativeDriver: true }),
          Animated.spring(titleOffset, { toValue: 0, friction: 8, useNativeDriver: true }),
        ]),
      ]).start();
      const timer = setTimeout(() => setShowIntro(false), 2700);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [logoOpacity, logoScale, reduceMotion, showIntro, titleOffset, titleOpacity]);

  useEffect(() => {
    if (!showIntro && account) loadNews();
  }, [account, loadNews, showIntro]);

  useEffect(() => {
    let timer;
    const resetWhenDayChanges = () => {
      const today = getLocalDayKey(new Date());
      if (today === currentDayRef.current) return;
      currentDayRef.current = today;
      setCurrentDay(today);
      setError("");
      setRefreshing(false);
      loadNews({ silent: true });
    };
    const scheduleMidnightReset = () => {
      const now = new Date();
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(() => {
        resetWhenDayChanges();
        scheduleMidnightReset();
      }, midnight.getTime() - now.getTime());
    };
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") resetWhenDayChanges();
    });

    scheduleMidnightReset();
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [loadNews]);

  useEffect(() => {
    if (!account || showIntro) return undefined;

    let timer;
    const startPolling = () => {
      clearInterval(timer);
      if (AppState.currentState === "active") {
        timer = setInterval(() => loadNews({ silent: true }), 60_000);
      }
    };
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        startPolling();
        loadNews({ silent: true });
      } else {
        clearInterval(timer);
      }
    });

    startPolling();
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [account, loadNews, showIntro]);

  const sendAccountCode = async () => {
    setAccountError("");
    if (!consentAccepted) {
      setAccountError("Acceptez l’enregistrement de vos informations pour créer votre compte.");
      return;
    }
    setAccountBusy(true);
    try {
      await requestAccountCode(ACCOUNT_API_URL, { name: accountName, email: accountEmail });
      setAccountEmail(accountEmail.trim().toLowerCase());
      setAccountStep("code");
    } catch (requestError) {
      setAccountError(requestError.message || "Impossible d’envoyer le code de vérification.");
    } finally {
      setAccountBusy(false);
    }
  };

  const confirmAccountCode = async () => {
    setAccountError("");
    setAccountBusy(true);
    try {
      const result = await verifyRegistrationCode(ACCOUNT_API_URL, {
        email: accountEmail,
        code: verificationCode,
      });
      if (!result.verificationToken) {
        throw new Error("Le service n’a pas confirmé l’adresse e-mail. Réessayez.");
      }
      setVerificationToken(result.verificationToken);
      setAccountStep("credentials");
    } catch (verifyError) {
      setAccountError(verifyError.message || "Le code n’a pas pu être vérifié.");
    } finally {
      setAccountBusy(false);
    }
  };

  const finishAccountCreation = async () => {
    setAccountError("");
    setAccountBusy(true);
    try {
      const result = await createAccount(ACCOUNT_API_URL, {
        verificationToken,
        username,
        password,
        passwordConfirmation,
      });
      if (!result.account?.email || !result.account?.id || !result.account?.name) {
        throw new Error("Le service n’a pas terminé la création du compte.");
      }
      await SecureStore.setItemAsync(ACCOUNT_STORAGE_KEY, JSON.stringify(result.account));
      setAccount(result.account);
    } catch (createError) {
      setAccountError(createError.message || "Impossible de créer le compte.");
    } finally {
      setAccountBusy(false);
    }
  };

  const signIn = async () => {
    setAccountError("");
    setAccountBusy(true);
    try {
      const result = await loginAccount(ACCOUNT_API_URL, { username, password });
      if (!result.account?.email || !result.account?.id || !result.account?.name) {
        throw new Error("Le service n’a pas confirmé la connexion.");
      }
      await SecureStore.setItemAsync(ACCOUNT_STORAGE_KEY, JSON.stringify(result.account));
      setAccount(result.account);
    } catch (loginError) {
      setAccountError(loginError.message || "Connexion impossible.");
    } finally {
      setAccountBusy(false);
    }
  };

  const switchAuthMode = (mode) => {
    setAuthMode(mode);
    setAccountStep("details");
    setVerificationCode("");
    setVerificationToken("");
    setPassword("");
    setPasswordConfirmation("");
    setAccountError("");
  };

  const signOut = async () => {
    try {
      await SecureStore.deleteItemAsync(ACCOUNT_STORAGE_KEY);
      setMenuVisible(false);
      setAccount(null);
      setAccountName("");
      setAccountEmail("");
      setVerificationCode("");
      setUsername("");
      setPassword("");
      setPasswordConfirmation("");
      setVerificationToken("");
      setAuthMode("login");
      setAccountStep("details");
      setConsentAccepted(false);
      setShowIntro(false);
    } catch {
      Alert.alert("Déconnexion impossible", "La session n’a pas pu être supprimée de cet appareil.");
    }
  };

  const showAnimation = !animationFailed && !reduceMotion;

  if (showIntro) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" backgroundColor={COLORS.navy} translucent={false} hidden={false} />
        <View style={styles.intro}>
          <Animated.View
            style={[
              styles.introLogoFrame,
              { opacity: logoOpacity, transform: [{ scale: logoScale }] },
            ]}
          >
            {showAnimation ? (
              <Video
                source={animation}
                style={styles.logo}
                resizeMode={ResizeMode.CONTAIN}
                shouldPlay
                isLooping={false}
                isMuted
                useNativeControls={false}
                onError={() => setAnimationFailed(true)}
                accessibilityLabel="Animation du logo Briefly"
              />
            ) : (
              <Image
                source={logo}
                style={styles.logo}
                resizeMode="contain"
                accessible
                accessibilityLabel="Logo Briefly"
              />
            )}
          </Animated.View>
          <Animated.View
            style={[
              styles.introText,
              { opacity: titleOpacity, transform: [{ translateY: titleOffset }] },
            ]}
          >
            <Text style={styles.wordmark} accessibilityRole="header">Briefly</Text>
            <View style={styles.accent} />
            <Text style={styles.introGreeting}>Bonjour</Text>
            <Text style={styles.introTagline}>Toute l’actualité. À l’essentiel.</Text>
          </Animated.View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Passer l’introduction"
            onPress={() => setShowIntro(false)}
            style={styles.skipButton}
          >
            <Text style={styles.skipText}>Passer</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!accountLoaded) {
    return (
      <SafeAreaView style={[styles.safeArea, styles.centeredState]}>
        <StatusBar style="light" backgroundColor={COLORS.navy} translucent={false} hidden={false} />
        <ActivityIndicator color={COLORS.coral} size="large" />
        <Text style={styles.stateCopy}>Préparation de votre espace…</Text>
      </SafeAreaView>
    );
  }

  if (!account) {
    const isSignup = authMode === "signup";
    const isLogin = !isSignup;
    const authTitle = isLogin
      ? "Heureux de vous revoir."
      : accountStep === "details"
        ? "Bienvenue chez vous."
        : accountStep === "code"
          ? "Vérifiez votre e-mail."
          : "Choisissez vos identifiants.";
    const authEyebrow = isLogin
      ? "VOTRE ESPACE PERSONNEL"
      : accountStep === "code"
        ? "VÉRIFICATION SÉCURISÉE"
        : accountStep === "credentials"
          ? "DERNIÈRE ÉTAPE"
          : "CRÉATION DE VOTRE COMPTE";
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" backgroundColor={COLORS.navy} translucent={false} hidden={false} />
        <ScrollView contentContainerStyle={styles.authScroll}>
          <View style={styles.authTop}>
            <Image source={logo} style={styles.authLogo} accessible accessibilityLabel="Logo Briefly" />
            <Text style={styles.authBrand}>Briefly</Text>
            <Text style={styles.authEdition}>L’ACTUALITÉ, À L’ESSENTIEL</Text>
          </View>
          <View style={styles.authCard}>
            <Text style={styles.authEyebrow}>{authEyebrow}</Text>
            <Text style={styles.authTitle} accessibilityRole="header">
              {authTitle}
            </Text>
            <Text style={styles.authDescription}>
              {isLogin
                ? "Connectez-vous avec votre nom d’utilisateur et votre mot de passe."
                : accountStep === "details"
                  ? "Confirmez votre e-mail ; vous choisirez ensuite un nom d’utilisateur et un mot de passe."
                  : accountStep === "code"
                    ? `Nous avons envoyé un code à 6 chiffres à ${accountEmail}.`
                    : "Votre e-mail est vérifié. Définissez les identifiants à utiliser lors de vos prochaines connexions."}
            </Text>

            {isLogin ? (
              <>
                <Text style={styles.inputLabel}>NOM D’UTILISATEUR</Text>
                <TextInput
                  accessibilityLabel="Nom d’utilisateur"
                  autoCapitalize="none"
                  autoComplete="username"
                  autoCorrect={false}
                  onChangeText={setUsername}
                  placeholder="ex. camille.martin"
                  placeholderTextColor="#8490a5"
                  returnKeyType="next"
                  style={styles.textInput}
                  value={username}
                />
                <Text style={styles.inputLabel}>MOT DE PASSE</Text>
                <TextInput
                  accessibilityLabel="Mot de passe"
                  autoCapitalize="none"
                  autoComplete="current-password"
                  onChangeText={setPassword}
                  onSubmitEditing={signIn}
                  placeholder="Votre mot de passe"
                  placeholderTextColor="#8490a5"
                  returnKeyType="go"
                  secureTextEntry
                  style={styles.textInput}
                  value={password}
                />
              </>
            ) : accountStep === "details" ? (
              <>
                <Text style={styles.inputLabel}>VOTRE NOM</Text>
                <TextInput
                  accessibilityLabel="Votre nom"
                  autoCapitalize="words"
                  autoComplete="name"
                  onChangeText={setAccountName}
                  placeholder="Ex. Camille Martin"
                  placeholderTextColor="#8490a5"
                  returnKeyType="next"
                  style={styles.textInput}
                  value={accountName}
                />
                <Text style={styles.inputLabel}>VOTRE E-MAIL</Text>
                <TextInput
                  accessibilityLabel="Votre adresse e-mail"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect={false}
                  keyboardType="email-address"
                  onChangeText={setAccountEmail}
                  placeholder="vous@exemple.fr"
                  placeholderTextColor="#8490a5"
                  returnKeyType="send"
                  onSubmitEditing={sendAccountCode}
                  style={styles.textInput}
                  value={accountEmail}
                />
              </>
            ) : accountStep === "code" ? (
              <>
                <Text style={styles.inputLabel}>CODE DE VÉRIFICATION</Text>
                <TextInput
                  accessibilityLabel="Code de vérification à 6 chiffres"
                  autoComplete="one-time-code"
                  keyboardType="number-pad"
                  maxLength={6}
                  onChangeText={setVerificationCode}
                  placeholder="000000"
                  placeholderTextColor="#8490a5"
                  style={[styles.textInput, styles.codeInput]}
                  value={verificationCode}
                />
              </>
            ) : (
              <>
                <Text style={styles.inputLabel}>NOM D’UTILISATEUR</Text>
                <TextInput
                  accessibilityLabel="Choisir un nom d’utilisateur"
                  autoCapitalize="none"
                  autoComplete="username-new"
                  autoCorrect={false}
                  maxLength={24}
                  onChangeText={setUsername}
                  placeholder="3 à 24 caractères"
                  placeholderTextColor="#8490a5"
                  returnKeyType="next"
                  style={styles.textInput}
                  value={username}
                />
                <Text style={styles.inputLabel}>MOT DE PASSE (10 CARACTÈRES MINIMUM)</Text>
                <TextInput
                  accessibilityLabel="Créer un mot de passe d’au moins 10 caractères"
                  autoCapitalize="none"
                  autoComplete="new-password"
                  onChangeText={setPassword}
                  placeholder="Créer un mot de passe"
                  placeholderTextColor="#8490a5"
                  returnKeyType="next"
                  secureTextEntry
                  style={styles.textInput}
                  value={password}
                />
                <Text style={styles.inputLabel}>CONFIRMER LE MOT DE PASSE</Text>
                <TextInput
                  accessibilityLabel="Confirmer le mot de passe"
                  autoCapitalize="none"
                  autoComplete="new-password"
                  onChangeText={setPasswordConfirmation}
                  onSubmitEditing={finishAccountCreation}
                  placeholder="Saisir à nouveau le mot de passe"
                  placeholderTextColor="#8490a5"
                  returnKeyType="done"
                  secureTextEntry
                  style={styles.textInput}
                  value={passwordConfirmation}
                />
              </>
            )}

            {isSignup && accountStep === "details" ? (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: consentAccepted }}
                onPress={() => setConsentAccepted((accepted) => !accepted)}
                style={styles.consentRow}
              >
                <View style={[styles.consentCheckbox, consentAccepted && styles.consentCheckboxSelected]}>
                  {consentAccepted ? <Text style={styles.consentCheck}>✓</Text> : null}
                </View>
                <Text style={styles.consentText}>
                  J’accepte que mon nom, mon adresse e-mail vérifiée et mon nom d’utilisateur soient enregistrés dans la base de données Briefly. Mon mot de passe n’y est jamais enregistré en clair : seule son empreinte sécurisée est stockée. Seul le directeur du projet et son équipe autorisée peuvent consulter ces informations.
                </Text>
              </Pressable>
            ) : null}

            {accountError ? (
              <Text style={styles.authError} accessibilityLiveRegion="polite">{accountError}</Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={accountBusy || (isSignup && accountStep === "details" && !consentAccepted)}
              onPress={
                isLogin
                  ? signIn
                  : accountStep === "details"
                    ? sendAccountCode
                    : accountStep === "code"
                      ? confirmAccountCode
                      : finishAccountCreation
              }
              style={({ pressed }) => [
                styles.primaryButton,
                pressed && styles.articlePressed,
                (accountBusy || (isSignup && accountStep === "details" && !consentAccepted)) && styles.buttonDisabled,
              ]}
            >
              {accountBusy ? (
                <View style={styles.busyButtonContent}>
                  <ActivityIndicator color={COLORS.navy} />
                  <Text style={styles.busyButtonLabel}>
                    {isLogin
                      ? "Connexion sécurisée…"
                      : accountStep === "credentials"
                        ? "Création du compte…"
                        : "Vérification en cours…"}
                  </Text>
                </View>
              ) : (
                <Text style={styles.primaryButtonText}>
                  {isLogin
                    ? "Se connecter"
                    : accountStep === "details"
                      ? "Continuer par e-mail"
                      : accountStep === "code"
                        ? "Vérifier l’e-mail"
                        : "Créer mon compte"}
                </Text>
              )}
            </Pressable>
            {isSignup && accountStep === "code" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setAccountStep("details");
                  setVerificationCode("");
                  setAccountError("");
                }}
                style={styles.textButton}
              >
                <Text style={styles.textButtonLabel}>Modifier mon e-mail</Text>
              </Pressable>
            ) : null}
            {isSignup && accountStep === "credentials" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setAccountStep("details");
                  setVerificationCode("");
                  setVerificationToken("");
                  setAccountError("");
                }}
                style={styles.textButton}
              >
                <Text style={styles.textButtonLabel}>Recommencer la vérification de l’e-mail</Text>
              </Pressable>
            ) : null}
            <Text style={styles.privacyNote}>
              {isLogin
                ? "Votre mot de passe n’est jamais enregistré sur cet appareil."
                : "Le code confirme votre adresse. Seule une empreinte sécurisée du mot de passe est conservée côté service."}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => switchAuthMode(isLogin ? "signup" : "login")}
              style={styles.textButton}
            >
              <Text style={styles.textButtonLabel}>
                {isLogin ? "Pas encore de compte ? Créer un compte" : "Déjà un compte ? Se connecter"}
              </Text>
            </Pressable>
          </View>
          <Text style={styles.authFooter}>Votre journal, pensé pour vous.</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const refresh = () => {
    setRefreshing(true);
    loadNews();
  };

  const openArticle = async (article) => {
    if (!article?.url) {
      Alert.alert("Article indisponible", "Le lien vers cet article n’est pas disponible.");
      return;
    }
    try {
      await Linking.openURL(article.url);
    } catch {
      Alert.alert("Ouverture impossible", "L’article Euronews n’a pas pu être ouvert.");
    }
  };

  const visibleArticles = activeTab === "aujourdhui"
    ? filterArticlesForDay(articles, currentDay)
    : articles;

  const tabs = [
    { id: "aujourdhui", label: "Aujourd’hui", icon: "◷" },
    { id: "une", label: "À la une", icon: "✦" },
    { id: "continu", label: "En continu", icon: "≡" },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" backgroundColor={COLORS.navy} translucent={false} hidden={false} />
      <View style={styles.newsHeader}>
        <View style={styles.headerBrand}>
          <Image source={logo} style={styles.headerLogo} accessible accessibilityLabel="Logo Briefly" />
          <Text style={styles.headerWordmark}>Briefly</Text>
        </View>
        <View style={styles.headerActions}>
          <Text style={styles.headerDate}>{formattedToday()}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ouvrir le menu de compte"
            onPress={() => setMenuVisible(true)}
            style={styles.menuButton}
          >
            <Text style={styles.menuButtonText}>☰</Text>
          </Pressable>
        </View>
      </View>
      <ScrollView
        contentContainerStyle={styles.newsContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={COLORS.coral}
            colors={[COLORS.coral]}
          />
        }
      >
        <Text style={styles.eyebrow}>
          {activeTab === "continu" ? "MISES À JOUR EN DIRECT" : "LE JOURNAL DU JOUR"}
        </Text>
        <Text style={styles.newsTitle} accessibilityRole="header">
          {activeTab === "une" ? "À la une." : activeTab === "continu" ? "En continu." : "L’essentiel aujourd’hui."}
        </Text>
        <Text style={styles.newsIntro}>
          {activeTab === "continu"
            ? "Les dernières dépêches Euronews, actualisées automatiquement chaque minute."
            : activeTab === "une"
              ? "Découvrez les informations essentielles du moment."
              : "Les nouvelles importantes publiées aujourd’hui, réunies au même endroit."}
        </Text>

        {loading && articles.length === 0 ? (
          <View style={styles.stateCard} accessibilityLiveRegion="polite">
            <ActivityIndicator color={COLORS.coral} size="large" />
            <Text style={styles.stateTitle}>On prépare votre édition…</Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.stateCard} accessibilityLiveRegion="polite">
            <Text style={styles.stateTitle}>L’actualité ne répond pas.</Text>
            <Text style={styles.stateCopy}>{error}</Text>
            <Pressable onPress={loadNews} style={styles.retryButton} accessibilityRole="button">
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : null}

        {!loading && !error && NEWS_API_URL && articles.length === 0 ? (
          <View style={styles.stateCard} accessibilityLiveRegion="polite">
            <Text style={styles.stateTitle}>Pas encore d’articles pour aujourd’hui.</Text>
            <Text style={styles.stateCopy}>Tirez vers le bas pour actualiser.</Text>
          </View>
        ) : null}

        {visibleArticles[0] ? (
          <Pressable
            key={visibleArticles[0].id}
            accessibilityRole="button"
            accessibilityLabel={`Lire l’article : ${visibleArticles[0].title}`}
            onPress={() => setSelectedArticle(visibleArticles[0])}
            style={({ pressed }) => [styles.featuredCard, pressed && styles.articlePressed]}
          >
            {visibleArticles[0].imageUrl ? (
              <Image
                source={{ uri: visibleArticles[0].imageUrl }}
                style={styles.featuredImage}
                resizeMode="cover"
                accessible
                accessibilityLabel={`Image : ${visibleArticles[0].title}`}
              />
            ) : null}
            <View style={styles.featuredBody}>
              <Text style={styles.featuredKicker}>
                {visibleArticles[0].source || "EURONEWS"} · {activeTab === "une" ? "À LA UNE" : "À LIRE"}
              </Text>
              <Text style={styles.featuredTitle}>{visibleArticles[0].title}</Text>
              {visibleArticles[0].summary ? (
                <Text style={styles.articleSummary}>{visibleArticles[0].summary}</Text>
              ) : null}
              {visibleArticles[0].publishedAt ? (
                <Text style={styles.articleDate}>{visibleArticles[0].publishedAt}</Text>
              ) : null}
              <Text style={styles.articleLink}>Lire l’article complet sur Euronews →</Text>
            </View>
          </Pressable>
        ) : null}

        {activeTab !== "une" ? visibleArticles.slice(1).map((article) => (
          <Pressable
            key={article.id}
            accessibilityRole="button"
            accessibilityLabel={`Lire l’article : ${article.title}`}
            onPress={() => setSelectedArticle(article)}
            style={({ pressed }) => [styles.articleCard, pressed && styles.articlePressed]}
          >
            {article.source ? <Text style={styles.articleSource}>{article.source}</Text> : null}
            <Text style={styles.articleTitle}>{article.title}</Text>
            {article.summary ? <Text style={styles.articleSummary}>{article.summary}</Text> : null}
            {article.publishedAt ? (
              <Text style={styles.articleDate}>{article.publishedAt}</Text>
            ) : null}
            <Text style={styles.articleLink}>Lire l’article complet →</Text>
          </Pressable>
        )) : null}
        <Text style={styles.footerNote}>
          {Platform.OS === "ios" ? "Une édition, chaque jour." : "L’essentiel, chaque jour."}
        </Text>
      </ScrollView>
      <View style={styles.bottomNavigation} accessibilityRole="tablist">
        {tabs.map((tab) => (
          <Pressable
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === tab.id }}
            onPress={() => setActiveTab(tab.id)}
            style={styles.bottomTab}
          >
            <Text style={[styles.bottomTabIcon, activeTab === tab.id && styles.bottomTabSelected]}>
              {tab.icon}
            </Text>
            <Text style={[styles.bottomTabLabel, activeTab === tab.id && styles.bottomTabSelected]}>
              {tab.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Modal
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
        transparent
        visible={menuVisible}
      >
        <View style={styles.menuOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer le menu"
            onPress={() => setMenuVisible(false)}
            style={styles.menuScrim}
          />
          <View style={styles.menuPanel}>
            <View style={styles.menuPanelHeader}>
              <View style={styles.profileAvatar}>
                <Text style={styles.profileAvatarText}>{account.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.profileIdentity}>
                <Text style={styles.profileName}>{account.name}</Text>
                <Text style={styles.profileEmail}>{account.email}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Fermer"
                onPress={() => setMenuVisible(false)}
                style={styles.menuClose}
              >
                <Text style={styles.menuCloseText}>×</Text>
              </Pressable>
            </View>
            <View style={styles.menuDivider} />
            <Text style={styles.menuSectionLabel}>VOTRE JOURNAL</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => { setActiveTab("une"); setMenuVisible(false); }}
              style={styles.menuItem}
            >
              <Text style={styles.menuItemIcon}>✦</Text>
              <Text style={styles.menuItemText}>À la une</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => { setActiveTab("continu"); setMenuVisible(false); }}
              style={styles.menuItem}
            >
              <Text style={styles.menuItemIcon}>◷</Text>
              <Text style={styles.menuItemText}>En continu</Text>
            </Pressable>
            <View style={styles.menuDivider} />
            <Pressable accessibilityRole="button" onPress={signOut} style={styles.signOutButton}>
              <Text style={styles.signOutText}>Se déconnecter</Text>
            </Pressable>
            <Text style={styles.menuVersion}>Briefly · L’essentiel, chaque jour</Text>
          </View>
        </View>
      </Modal>
      <Modal
        animationType="slide"
        onRequestClose={() => setSelectedArticle(null)}
        transparent
        visible={Boolean(selectedArticle)}
      >
        <View style={styles.articleModalOverlay}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fermer le détail de l’article"
            onPress={() => setSelectedArticle(null)}
            style={styles.menuScrim}
          />
          {selectedArticle ? (
            <View style={styles.articleDetailPanel}>
              <View style={styles.articleDetailHandle} />
              <ScrollView contentContainerStyle={styles.articleDetailContent}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Fermer"
                  onPress={() => setSelectedArticle(null)}
                  style={styles.articleDetailClose}
                >
                  <Text style={styles.menuCloseText}>×</Text>
                </Pressable>
                {selectedArticle.imageUrl ? (
                  <Image
                    source={{ uri: selectedArticle.imageUrl }}
                    style={styles.articleDetailImage}
                    resizeMode="cover"
                    accessible
                    accessibilityLabel={`Image : ${selectedArticle.title}`}
                  />
                ) : null}
                <Text style={styles.articleSource}>{selectedArticle.source || "EURONEWS"}</Text>
                <Text style={styles.articleDetailTitle} accessibilityRole="header">
                  {selectedArticle.title}
                </Text>
                {selectedArticle.publishedAt ? (
                  <Text style={styles.articleDate}>{selectedArticle.publishedAt}</Text>
                ) : null}
                {selectedArticle.summary ? (
                  <Text style={styles.articleDetailSummary}>{selectedArticle.summary}</Text>
                ) : null}
                <Text style={styles.articleDetailNote}>
                  Pour lire le reportage complet et ses informations complémentaires, ouvrez l’article sur Euronews.
                </Text>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => openArticle(selectedArticle)}
                  style={styles.articleOpenButton}
                >
                  <Text style={styles.articleOpenButtonText}>Ouvrir l’article complet ↗</Text>
                </Pressable>
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const COLORS = {
  navy: "#14213d",
  cream: "#f5f1e8",
  coral: "#ff5a36",
  muted: "#aeb7c8",
  panel: "#1d2b48",
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.navy,
  },
  centeredState: {
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  authScroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 28,
  },
  authTop: {
    alignItems: "center",
    marginBottom: 26,
  },
  authLogo: {
    width: 68,
    height: 68,
    marginBottom: 8,
    borderRadius: 18,
  },
  authBrand: {
    color: COLORS.cream,
    fontSize: 32,
    fontWeight: "800",
    letterSpacing: -1.2,
  },
  authEdition: {
    marginTop: 7,
    color: COLORS.coral,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 2,
  },
  authCard: {
    padding: 22,
    borderWidth: 1,
    borderColor: "#ffffff20",
    borderRadius: 22,
    backgroundColor: COLORS.panel,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  authEyebrow: {
    color: COLORS.coral,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  authTitle: {
    marginTop: 10,
    color: COLORS.cream,
    fontSize: 27,
    fontWeight: "700",
    letterSpacing: -0.8,
  },
  authDescription: {
    marginTop: 8,
    marginBottom: 23,
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  inputLabel: {
    marginTop: 14,
    marginBottom: 8,
    color: "#c5ccda",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  textInput: {
    minHeight: 52,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderColor: "#ffffff24",
    borderRadius: 13,
    backgroundColor: "#111d34",
    color: COLORS.cream,
    fontSize: 15,
  },
  codeInput: {
    fontSize: 25,
    fontWeight: "700",
    letterSpacing: 8,
    textAlign: "center",
  },
  authError: {
    marginTop: 14,
    color: "#ff9b83",
    fontSize: 13,
    lineHeight: 19,
  },
  primaryButton: {
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 22,
    borderRadius: 14,
    backgroundColor: COLORS.coral,
  },
  primaryButtonText: {
    color: COLORS.navy,
    fontSize: 15,
    fontWeight: "800",
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  busyButtonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  busyButtonLabel: {
    color: COLORS.navy,
    fontSize: 14,
    fontWeight: "700",
  },
  textButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  textButtonLabel: {
    color: COLORS.cream,
    fontSize: 13,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  privacyNote: {
    marginTop: 16,
    color: "#929db1",
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
  },
  consentRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    marginTop: 18,
  },
  consentCheckbox: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
    borderWidth: 1,
    borderColor: "#8995aa",
    borderRadius: 6,
  },
  consentCheckboxSelected: {
    borderColor: COLORS.coral,
    backgroundColor: COLORS.coral,
  },
  consentCheck: {
    color: COLORS.navy,
    fontSize: 15,
    fontWeight: "800",
  },
  consentText: {
    flex: 1,
    color: "#b9c1d0",
    fontSize: 12,
    lineHeight: 18,
  },
  authFooter: {
    marginTop: 20,
    color: "#8792a8",
    fontSize: 12,
    textAlign: "center",
  },
  intro: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    backgroundColor: COLORS.navy,
  },
  introLogoFrame: {
    width: 218,
    height: 218,
    marginBottom: 28,
    overflow: "hidden",
    borderRadius: 999,
  },
  logo: {
    width: "100%",
    height: "100%",
  },
  introText: {
    alignItems: "center",
  },
  wordmark: {
    color: COLORS.cream,
    fontSize: 54,
    fontWeight: "700",
    letterSpacing: -2.5,
    lineHeight: 64,
  },
  accent: {
    width: 42,
    height: 5,
    marginTop: 20,
    marginBottom: 19,
    borderRadius: 4,
    backgroundColor: COLORS.coral,
  },
  introGreeting: {
    color: COLORS.cream,
    fontSize: 30,
    fontWeight: "600",
  },
  introTagline: {
    marginTop: 11,
    color: "#c7cbd4",
    fontSize: 15,
    lineHeight: 23,
    textAlign: "center",
  },
  skipButton: {
    position: "absolute",
    right: 22,
    bottom: 18,
    minWidth: 64,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  skipText: {
    color: COLORS.muted,
    fontSize: 14,
    textDecorationLine: "underline",
    textUnderlineOffset: 3,
  },
  newsHeader: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#ffffff22",
  },
  headerBrand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  headerLogo: {
    width: 48,
    height: 48,
    borderRadius: 20,
  },
  headerWordmark: {
    color: COLORS.cream,
    fontSize: 21,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  headerDate: {
    color: COLORS.muted,
    fontSize: 13,
    textTransform: "capitalize",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  menuButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#ffffff20",
    borderRadius: 14,
    backgroundColor: COLORS.panel,
  },
  menuButtonText: {
    color: COLORS.cream,
    fontSize: 21,
    lineHeight: 25,
  },
  newsContent: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 32,
    paddingBottom: 24,
  },
  bottomNavigation: {
    flexDirection: "row",
    justifyContent: "space-around",
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: Platform.OS === "ios" ? 9 : 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#ffffff26",
    backgroundColor: "#101b31",
  },
  bottomTab: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  bottomTabIcon: {
    color: COLORS.muted,
    fontSize: 17,
    fontWeight: "700",
  },
  bottomTabLabel: {
    color: COLORS.muted,
    fontSize: 11,
    fontWeight: "700",
  },
  bottomTabSelected: {
    color: COLORS.coral,
  },
  eyebrow: {
    marginBottom: 9,
    color: COLORS.coral,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.7,
  },
  newsTitle: {
    color: COLORS.cream,
    fontSize: 34,
    fontWeight: "700",
    letterSpacing: -1,
    lineHeight: 42,
  },
  newsIntro: {
    marginTop: 8,
    marginBottom: 25,
    color: COLORS.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  stateCard: {
    alignItems: "center",
    paddingHorizontal: 22,
    paddingVertical: 28,
    borderWidth: 1,
    borderColor: "#ffffff1c",
    borderRadius: 18,
    backgroundColor: COLORS.panel,
  },
  stateSymbol: {
    marginBottom: 10,
    color: COLORS.coral,
    fontSize: 32,
  },
  stateTitle: {
    marginTop: 12,
    color: COLORS.cream,
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  stateCopy: {
    marginTop: 8,
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  featuredCard: {
    marginBottom: 15,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#ffffff1c",
    borderRadius: 18,
    backgroundColor: COLORS.panel,
  },
  featuredImage: {
    width: "100%",
    height: 190,
    backgroundColor: "#263653",
  },
  featuredBody: {
    padding: 18,
  },
  featuredKicker: {
    marginBottom: 10,
    color: COLORS.coral,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  featuredTitle: {
    color: COLORS.cream,
    fontSize: 22,
    fontWeight: "700",
    lineHeight: 29,
  },
  articleLink: {
    marginTop: 13,
    color: COLORS.coral,
    fontSize: 13,
    fontWeight: "700",
  },
  retryButton: {
    minHeight: 46,
    justifyContent: "center",
    marginTop: 17,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: COLORS.coral,
  },
  retryText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  articleCard: {
    marginBottom: 13,
    padding: 18,
    borderWidth: 1,
    borderColor: "#ffffff1c",
    borderRadius: 16,
    backgroundColor: COLORS.panel,
  },
  articlePressed: {
    opacity: 0.78,
  },
  articleSource: {
    marginBottom: 9,
    color: COLORS.coral,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.1,
    textTransform: "uppercase",
  },
  articleTitle: {
    color: COLORS.cream,
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 25,
  },
  articleSummary: {
    marginTop: 8,
    color: "#c7cbd4",
    fontSize: 14,
    lineHeight: 21,
  },
  articleDate: {
    marginTop: 12,
    color: COLORS.muted,
    fontSize: 12,
  },
  footerNote: {
    marginTop: 27,
    color: "#8792a8",
    fontSize: 12,
    textAlign: "center",
  },
  menuOverlay: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "flex-end",
    backgroundColor: "#050b16aa",
  },
  menuScrim: {
    ...StyleSheet.absoluteFillObject,
  },
  menuPanel: {
    width: "84%",
    maxWidth: 360,
    paddingHorizontal: 21,
    paddingTop: 64,
    paddingBottom: 30,
    backgroundColor: "#101b31",
    borderLeftWidth: 1,
    borderLeftColor: "#ffffff20",
  },
  menuPanelHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  profileAvatar: {
    width: 50,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: COLORS.coral,
  },
  profileAvatarText: {
    color: COLORS.navy,
    fontSize: 23,
    fontWeight: "800",
  },
  profileIdentity: {
    flex: 1,
    marginLeft: 12,
  },
  profileName: {
    color: COLORS.cream,
    fontSize: 15,
    fontWeight: "700",
  },
  profileEmail: {
    marginTop: 3,
    color: COLORS.muted,
    fontSize: 12,
  },
  menuClose: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 7,
    borderRadius: 13,
    backgroundColor: COLORS.panel,
  },
  menuCloseText: {
    color: COLORS.cream,
    fontSize: 27,
    lineHeight: 30,
  },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 22,
    backgroundColor: "#ffffff26",
  },
  menuSectionLabel: {
    marginBottom: 11,
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.3,
  },
  menuItem: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 13,
    borderRadius: 13,
  },
  menuItemIcon: {
    width: 28,
    color: COLORS.coral,
    fontSize: 18,
  },
  menuItemText: {
    color: COLORS.cream,
    fontSize: 14,
    fontWeight: "600",
  },
  signOutButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#ff5a3655",
    borderRadius: 13,
  },
  signOutText: {
    color: "#ff9b83",
    fontSize: 14,
    fontWeight: "700",
  },
  menuVersion: {
    position: "absolute",
    right: 21,
    bottom: 20,
    left: 21,
    color: "#7f8ba1",
    fontSize: 11,
  },
  articleModalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "#050b16aa",
  },
  articleDetailPanel: {
    maxHeight: "88%",
    paddingTop: 10,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: "#ffffff20",
    backgroundColor: "#101b31",
  },
  articleDetailHandle: {
    alignSelf: "center",
    width: 42,
    height: 4,
    marginBottom: 8,
    borderRadius: 4,
    backgroundColor: "#ffffff50",
  },
  articleDetailContent: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 30,
  },
  articleDetailClose: {
    alignSelf: "flex-end",
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    borderRadius: 13,
    backgroundColor: COLORS.panel,
  },
  articleDetailImage: {
    width: "100%",
    height: 210,
    marginBottom: 18,
    borderRadius: 16,
    backgroundColor: "#263653",
  },
  articleDetailTitle: {
    marginTop: 9,
    color: COLORS.cream,
    fontSize: 25,
    fontWeight: "800",
    lineHeight: 33,
  },
  articleDetailSummary: {
    marginTop: 18,
    color: "#e1e4eb",
    fontSize: 16,
    lineHeight: 25,
  },
  articleDetailNote: {
    marginTop: 18,
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  articleOpenButton: {
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 22,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: COLORS.coral,
  },
  articleOpenButtonText: {
    color: COLORS.navy,
    fontSize: 15,
    fontWeight: "800",
  },
});
