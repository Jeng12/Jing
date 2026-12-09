import type { NavigatorScreenParams, CompositeScreenProps } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';

export type AuthStackParamList = {
  Root: undefined;
  Login: undefined;
  SignUp: undefined;
  Verification: { email: string; name?: string; mode: 'signup' | 'reset' };
  ResetPassword: undefined;
  CreateNewPassword: undefined;
};

export type MainTabParamList = {
  Today: undefined;
  Sport: undefined;
  Trends: undefined;
  Learn: undefined;
  Profile: undefined;
};

/** Signed-in app: the tabs plus screens any tab can open on top of them. */
export type AppStackParamList = {
  Tabs: NavigatorScreenParams<MainTabParamList>;
  LogHealth: undefined;
  Summary: undefined;
  Watch: undefined;
  Goals: undefined;
  EditProfile: undefined;
  HeartRate: undefined;
  Coach: undefined;
  Workout: undefined;
  /** Without an id: the workout that was just finished and is not saved yet. */
  WorkoutSummary: { workoutId?: string } | undefined;
  /** Full-screen animated route; without an id, the unsaved draft. */
  RoutePlayback: { workoutId?: string } | undefined;
  /** Share images, GIF and video of a workout (no id: the unsaved draft). */
  ShareWorkout: { workoutId?: string } | undefined;
  EditWorkout: { workoutId: string };
  ImportActivities: undefined;
};

export type AuthScreenProps<T extends keyof AuthStackParamList> = NativeStackScreenProps<AuthStackParamList, T>;

export type AppScreenProps<T extends keyof AppStackParamList> = NativeStackScreenProps<AppStackParamList, T>;

export type TabScreenProps<T extends keyof MainTabParamList> = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, T>,
  NativeStackScreenProps<AppStackParamList>
>;
