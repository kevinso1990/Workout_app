import React, { useMemo, useEffect, useState } from "react";
import { View, ActivityIndicator } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import MainTabNavigator from "@/navigation/MainTabNavigator";
import OnboardingStackNavigator from "@/navigation/OnboardingStackNavigator";
import CreatePlanScreen from "@/screens/CreatePlanScreen";
import EditPlanScreen from "@/screens/EditPlanScreen";
import PlanDetailScreen from "@/screens/PlanDetailScreen";
import PersonalRecordsScreen from "@/screens/PersonalRecordsScreen";
import ImportWorkoutScreen from "@/screens/ImportWorkoutScreen";
import GoalPlanScreen from "@/screens/GoalPlanScreen";
import StartWorkoutScreen from "@/screens/main/StartWorkoutScreen";
import ActiveWorkoutScreen from "@/screens/main/ActiveWorkoutScreen";
import LogCardioScreen from "@/screens/LogCardioScreen";
import CoachChatScreen from "@/screens/CoachChatScreen";
import DisclaimerScreen from "@/screens/DisclaimerScreen";
import { HeaderTitle } from "@/components/HeaderTitle";
import { ModalCloseButton } from "@/components/ModalCloseButton";
import { useTranslation } from "react-i18next";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { HEVY } from "@/constants/hevyLayout";
import { useScreenOptions } from "@/hooks/useScreenOptions";
import { useTheme } from "@/hooks/useTheme";
import {
  getDisclaimerAccepted,
  getOnboardingComplete,
} from "@/lib/storage";
import { restoreFromCloudIfEmpty } from "@/lib/cloudSync";

export type RootStackParamList = {
  Disclaimer: undefined;
  Onboarding: undefined;
  Main: undefined;
  CreatePlan: undefined;
  EditPlan: { planId: string };
  PlanDetail: { planId: string };
  PersonalRecords: undefined;
  ImportWorkout: undefined;
  GoalPlan: undefined;
  StartWorkout: { planId?: string };
  ActiveWorkout: {
    planId: string;
    planName: string;
    dayIndex: number;
    restored?: boolean;
  };
  LogCardio:
    | {
        prefilledDate?: string;
        /** Prefill from the day's sport appointment. */
        sport?: string;
        customLabel?: string;
        durationMinutes?: number;
      }
    | undefined;
  /** `seed`: the daily coach tip the chat opens with, when started from it. */
  CoachChat: { seed?: string } | undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

type BootstrapTarget = "Disclaimer" | "Onboarding" | "Main";

type RootStackNavigatorProps = {
  onBootstrapRoute?: (route: BootstrapTarget) => void;
  onBootstrapComplete?: () => void;
};

export default function RootStackNavigator({
  onBootstrapRoute,
  onBootstrapComplete,
}: RootStackNavigatorProps) {
  const screenOptions = useScreenOptions();
  const { theme } = useTheme();
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(true);
  const [initialRoute, setInitialRoute] = useState<BootstrapTarget>("Disclaimer");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const disclaimerOk = await getDisclaimerAccepted();
        if (!disclaimerOk) {
          if (!cancelled) {
            setInitialRoute("Disclaimer");
            onBootstrapRoute?.("Disclaimer");
          }
          return;
        }
        // Cloud safety net: if local storage is empty but a backup id exists,
        // pull workouts/plans back before deciding where to route.
        await restoreFromCloudIfEmpty().catch(() => false);

        const onboardingComplete = await getOnboardingComplete();
        if (!cancelled) {
          const route = onboardingComplete ? "Main" : "Onboarding";
          setInitialRoute(route);
          onBootstrapRoute?.(route);
        }
      } catch (error) {
        console.error("Bootstrap error:", error);
        if (!cancelled) {
          setInitialRoute("Disclaimer");
          onBootstrapRoute?.("Disclaimer");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          onBootstrapComplete?.();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onBootstrapRoute, onBootstrapComplete]);

  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: theme.iron,
        }}
      >
        <BrandLogo height={56} testID="brand-logo-bootstrap" />
        <ActivityIndicator
          color={theme.primary}
          size="large"
          style={{ marginTop: 24 }}
        />
      </View>
    );
  }

  return (
    <Stack.Navigator
      screenOptions={screenOptions}
      initialRouteName={initialRoute}
    >
      <Stack.Screen
        name="Disclaimer"
        component={DisclaimerScreen}
        options={{
          headerShown: false,
          gestureEnabled: false,
          animation: "fade",
        }}
      />
      <Stack.Screen
        name="Onboarding"
        component={OnboardingStackNavigator}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Main"
        component={MainTabNavigator}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="CreatePlan"
        component={CreatePlanScreen}
        options={{
          // A modal says what it is and how to leave it; the wordmark
          // said neither.
          headerTitle: () => <HeaderTitle title={t("createPlan.title")} />,
          headerLeft: () => null,
          headerRight: () => <ModalCloseButton />,
          presentation: "modal",
        }}
      />
      <Stack.Screen
        name="CoachChat"
        component={CoachChatScreen}
        options={{
          headerTitle: () => <HeaderTitle title={t("coachChat.title")} />,
          headerBackTitle: "",
        }}
      />
      <Stack.Screen
        name="EditPlan"
        component={EditPlanScreen}
        options={{
          headerTitle: () => <HeaderTitle title={t("editPlan.title")} />,
          headerBackTitle: "",
        }}
      />
      <Stack.Screen
        name="PlanDetail"
        component={PlanDetailScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="PersonalRecords"
        component={PersonalRecordsScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="StartWorkout"
        component={StartWorkoutScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="ImportWorkout"
        component={ImportWorkoutScreen}
        options={{
          // A modal says what it is and how to leave it; the wordmark
          // said neither.
          headerTitle: () => <HeaderTitle title={t("plans.importBanner.title", { defaultValue: "Plan importieren" })} />,
          headerLeft: () => null,
          headerRight: () => <ModalCloseButton />,
          presentation: "modal",
        }}
      />
      <Stack.Screen
        name="GoalPlan"
        component={GoalPlanScreen}
        options={{
          // A modal says what it is and how to leave it; the wordmark
          // said neither.
          headerTitle: () => <HeaderTitle title={t("addWorkout.goalPlan")} />,
          headerLeft: () => null,
          headerRight: () => <ModalCloseButton />,
          presentation: "modal",
        }}
      />
      <Stack.Screen
        name="ActiveWorkout"
        component={ActiveWorkoutScreen}
        options={{
          headerShown: false,
          presentation: "fullScreenModal",
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="LogCardio"
        component={LogCardioScreen}
        options={{
          // A modal says what it is and how to leave it; the wordmark
          // said neither.
          headerTitle: () => <HeaderTitle title={t("addWorkout.logCardio")} />,
          headerLeft: () => null,
          headerRight: () => <ModalCloseButton />,
          presentation: "modal",
        }}
      />
    </Stack.Navigator>
  );
}
