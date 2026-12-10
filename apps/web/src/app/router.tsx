import { CoachContentPage } from '@/features/content/CoachContentPage';
import { ContentFormPage } from '@/features/content/ContentFormPage';
import { UserContentPage } from '@/features/content/UserContentPage';
import { ContentDetailPage } from '@/features/content/ContentDetailPage';
import { CoachChallengesPage } from '@/features/challenges/CoachChallengesPage';
import { ChallengeFormPage } from '@/features/challenges/ChallengeFormPage';
import { CoachChallengeDetailPage } from '@/features/challenges/CoachChallengeDetailPage';
import { UserChallengesPage } from '@/features/challenges/UserChallengesPage';
import { UserChallengeDetailPage } from '@/features/challenges/UserChallengeDetailPage';
import { DailyChallengeDetailPage } from '@/features/daily-challenges/DailyChallengeDetailPage';
import { DailyChallengeHistoryPage } from '@/features/daily-challenges/DailyChallengeHistoryPage';
import { CoachDailyChallengesPage } from '@/features/daily-challenges/CoachDailyChallengesPage';
import { DailyChallengeFormPage } from '@/features/daily-challenges/DailyChallengeFormPage';
import { CoachDailyChallengeDetailPage } from '@/features/daily-challenges/CoachDailyChallengeDetailPage';
import { Navigate, createBrowserRouter, type RouteObject } from 'react-router-dom';
import { UserLayout } from './layouts/UserLayout';
import { CoachLayout } from './layouts/CoachLayout';
import { PlaceholderPage } from './pages/PlaceholderPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { coachRoutes, userRoutes } from './routes';
import { UserRole } from '@neo/shared-types';
import { PublicOnly, RequireRole } from '@/features/auth/RouteGuards';
import { LoginPage } from '@/features/auth/LoginPage';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import { UsersListPage } from '@/features/users/UsersListPage';
import { CreateUserPage } from '@/features/users/CreateUserPage';
import { UserDetailPage } from '@/features/users/UserDetailPage';
import { GroupsListPage } from '@/features/groups/GroupsListPage';
import { GroupFormPage } from '@/features/groups/GroupFormPage';
import { GroupDetailPage } from '@/features/groups/GroupDetailPage';
import { WorkoutsListPage } from '@/features/workouts/WorkoutsListPage';
import { WorkoutFormPage } from '@/features/workouts/WorkoutFormPage';
import { CoachCalendarPage } from '@/features/calendar/CoachCalendarPage';
import { UserCalendarPage } from '@/features/calendar/UserCalendarPage';
import { UserWorkoutsPage } from '@/features/workouts/UserWorkoutsPage';
import { WorkoutDetailPage } from '@/features/workouts/WorkoutDetailPage';
import { FeedbackPage } from '@/features/workouts/FeedbackPage';
import { PlansListPage } from '@/features/nutrition/PlansListPage';
import { PlanEditorPage } from '@/features/nutrition/PlanEditorPage';
import { PlanDetailPage } from '@/features/nutrition/PlanDetailPage';
import { PlanAssignmentsPage } from '@/features/nutrition/PlanAssignmentsPage';
import { MyPlanPage } from '@/features/nutrition/MyPlanPage';
import { DiaryPage } from '@/features/food-diary/DiaryPage';
import { FoodReviewsPage } from '@/features/food-diary/FoodReviewsPage';
import { UserDashboardPage } from '@/features/statistics/UserDashboardPage';
import { CoachDashboardPage } from '@/features/statistics/CoachDashboardPage';
import { AdvancedStatsPage } from '@/features/statistics/AdvancedStatsPage';
import { CoachMessagesPage } from '@/features/messages/CoachMessagesPage';
import { UserMessagesPage } from '@/features/messages/UserMessagesPage';
import { SettingsPage } from '@/features/statistics/SettingsPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { NotificationsAdminLayout } from '@/features/notifications/admin/NotificationsAdminLayout';
import { AnnouncementsPage } from '@/features/notifications/admin/AnnouncementsPage';
import { TemplatesPage } from '@/features/notifications/admin/TemplatesPage';
import { GreetingsPage } from '@/features/notifications/admin/GreetingsPage';
import { NotificationSettingsPage } from '@/features/notifications/admin/NotificationSettingsPage';
import { DeliveryHistoryPage } from '@/features/notifications/admin/DeliveryHistoryPage';
import { ProfilePage } from '@/features/profile/ProfilePage';
import { SchedulesPage } from '@/features/nutrition/SchedulesPage';
import { NutritionGate } from '@/features/nutrition/NutritionGate';

const page = (title: string, spec: string) => <PlaceholderPage title={title} spec={spec} />;
const rel = (path: string, base: string) => path.slice(base.length + 1);

const userChildren: RouteObject[] = [
  { index: true, element: <Navigate to={userRoutes.dashboard} replace /> },
  { path: rel(userRoutes.dashboard, '/app'), element: <UserDashboardPage /> },
  { path: rel(userRoutes.calendar, '/app'), element: <UserCalendarPage /> },
  { path: rel(userRoutes.workouts, '/app'), element: <UserWorkoutsPage /> },
  { path: rel(userRoutes.workout(), '/app'), element: <WorkoutDetailPage /> },
  { path: rel(userRoutes.workoutFeedback(), '/app'), element: <FeedbackPage /> },
  // HU-38: Nutrición es un adicional; sin él, estas rutas muestran la pantalla de bloqueo.
  {
    element: <NutritionGate />,
    children: [
      { path: rel(userRoutes.nutrition, '/app'), element: <Navigate to={userRoutes.nutritionPlan} replace /> },
      { path: rel(userRoutes.nutritionPlan, '/app'), element: <MyPlanPage /> },
      { path: rel(userRoutes.nutritionDiary, '/app'), element: <DiaryPage /> },
      { path: rel(userRoutes.nutritionSchedules, '/app'), element: <SchedulesPage /> },
      { path: rel(userRoutes.nutritionReminders, '/app'), element: <Navigate to={userRoutes.nutritionSchedules} replace /> },
    ],
  },
  { path: rel(userRoutes.messages, '/app'), element: <UserMessagesPage /> },
  { path: rel(userRoutes.challenges, '/app'), element: <UserChallengesPage /> },
  { path: rel(userRoutes.challenge(), '/app'), element: <UserChallengeDetailPage /> },
  // HU-36: retos diarios (la ruta estática del historial gana sobre :id).
  { path: rel(userRoutes.dailyChallengesHistory, '/app'), element: <DailyChallengeHistoryPage /> },
  { path: rel(userRoutes.dailyChallenge(), '/app'), element: <DailyChallengeDetailPage /> },
  { path: rel(userRoutes.content, '/app'), element: <UserContentPage /> },
  { path: rel(userRoutes.contentItem(), '/app'), element: <ContentDetailPage /> },
  { path: rel(userRoutes.profile, '/app'), element: <ProfilePage /> },
  { path: rel(userRoutes.notifications, '/app'), element: <NotificationsPage /> },
];

const coachChildren: RouteObject[] = [
  { index: true, element: <Navigate to={coachRoutes.dashboard} replace /> },
  { path: rel(coachRoutes.dashboard, '/coach'), element: <CoachDashboardPage /> },
  { path: rel(coachRoutes.users, '/coach'), element: <UsersListPage /> },
  { path: rel(coachRoutes.usersCreate, '/coach'), element: <CreateUserPage /> },
  // HU-34: grupos de usuarias (las rutas estáticas ganan sobre /coach/users/:id).
  { path: rel(coachRoutes.groups, '/coach'), element: <GroupsListPage /> },
  { path: rel(coachRoutes.groupsCreate, '/coach'), element: <GroupFormPage /> },
  { path: rel(coachRoutes.group(), '/coach'), element: <GroupDetailPage /> },
  { path: rel(coachRoutes.groupEdit(), '/coach'), element: <GroupFormPage /> },
  // HU-08: vista 360 (resumen, alertas, seguimientos, entrenamientos, planes, datos, acceso e historial).
  { path: rel(coachRoutes.user(), '/coach'), element: <UserDetailPage /> },
  { path: rel(coachRoutes.calendar, '/coach'), element: <CoachCalendarPage /> },
  { path: rel(coachRoutes.workouts, '/coach'), element: <WorkoutsListPage /> },
  { path: rel(coachRoutes.workoutsCreate, '/coach'), element: <WorkoutFormPage /> },
  { path: rel(coachRoutes.workoutEdit(), '/coach'), element: <WorkoutFormPage /> },
  { path: rel(coachRoutes.nutritionPlans, '/coach'), element: <PlansListPage /> },
  { path: rel(coachRoutes.nutritionPlansCreate, '/coach'), element: <PlanEditorPage /> },
  { path: rel(coachRoutes.nutritionPlan(), '/coach'), element: <PlanDetailPage /> },
  { path: rel(coachRoutes.nutritionPlanEdit(), '/coach'), element: <PlanEditorPage /> },
  { path: rel(coachRoutes.nutritionPlanAssignments(), '/coach'), element: <PlanAssignmentsPage /> },
  { path: rel(coachRoutes.foodReviews, '/coach'), element: <FoodReviewsPage /> },
  { path: rel(coachRoutes.content, '/coach'), element: <CoachContentPage /> },
  { path: rel(coachRoutes.contentCreate, '/coach'), element: <ContentFormPage /> },
  { path: rel(coachRoutes.contentEdit(), '/coach'), element: <ContentFormPage /> },
  { path: rel(coachRoutes.challenges, '/coach'), element: <CoachChallengesPage /> },
  { path: rel(coachRoutes.challengesCreate, '/coach'), element: <ChallengeFormPage /> },
  // HU-36: retos diarios (las rutas estáticas /daily ganan sobre /coach/challenges/:id).
  { path: rel(coachRoutes.dailyChallenges, '/coach'), element: <CoachDailyChallengesPage /> },
  { path: rel(coachRoutes.dailyChallengesCreate, '/coach'), element: <DailyChallengeFormPage /> },
  { path: rel(coachRoutes.dailyChallenge(), '/coach'), element: <CoachDailyChallengeDetailPage /> },
  { path: rel(coachRoutes.dailyChallengeEdit(), '/coach'), element: <DailyChallengeFormPage /> },
  { path: rel(coachRoutes.challenge(), '/coach'), element: <CoachChallengeDetailPage /> },
  { path: rel(coachRoutes.challengeEdit(), '/coach'), element: <ChallengeFormPage /> },
  { path: rel(coachRoutes.statistics, '/coach'), element: <AdvancedStatsPage /> },
  { path: rel(coachRoutes.messages, '/coach'), element: <CoachMessagesPage /> },
  { path: rel(coachRoutes.messageThread(), '/coach'), element: <CoachMessagesPage /> },
  { path: rel(coachRoutes.settings, '/coach'), element: <SettingsPage /> },
  // Bandeja propia de la Coach (campana).
  { path: rel(coachRoutes.inbox, '/coach'), element: <NotificationsPage /> },
  // HU-37: administración de avisos (comunicados, plantillas, saludos, ajustes e historial).
  {
    path: rel(coachRoutes.notifications, '/coach'),
    element: <NotificationsAdminLayout />,
    children: [
      { index: true, element: <AnnouncementsPage /> },
      { path: rel(coachRoutes.notificationsTemplates, coachRoutes.notifications), element: <TemplatesPage /> },
      { path: rel(coachRoutes.notificationsGreetings, coachRoutes.notifications), element: <GreetingsPage /> },
      { path: rel(coachRoutes.notificationsSettings, coachRoutes.notifications), element: <NotificationSettingsPage /> },
      { path: rel(coachRoutes.notificationsHistory, coachRoutes.notifications), element: <DeliveryHistoryPage /> },
    ],
  },
];

export const routes: RouteObject[] = [
  { path: '/', element: <Navigate to={userRoutes.login} replace /> },
  {
    element: <PublicOnly />,
    children: [
      { path: userRoutes.login, element: <LoginPage /> },
      { path: userRoutes.forgotPassword, element: <ForgotPasswordPage /> },
    ],
  },
  // Sin PublicOnly: el enlace de invitación/recuperación debe funcionar aunque haya otra sesión abierta.
  { path: userRoutes.resetPassword, element: <ResetPasswordPage /> },
  { element: <RequireRole role={UserRole.USER} />, children: [{ path: userRoutes.root, element: <UserLayout />, children: userChildren }] },
  { element: <RequireRole role={UserRole.COACH} />, children: [{ path: coachRoutes.root, element: <CoachLayout />, children: coachChildren }] },
  { path: '*', element: <NotFoundPage /> },
];

export const router = createBrowserRouter(routes);
