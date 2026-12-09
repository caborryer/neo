/** Rutas de la web a las que apuntan los avisos (espejo de apps/web/src/app/routes.ts; sin tokens). */
export const userRoutes = {
  dashboard: '/app/dashboard',
  calendar: '/app/calendar',
  workout: (id: string) => `/app/workouts/${encodeURIComponent(id)}`,
  nutritionPlan: '/app/nutrition/my-plan',
  nutritionDiary: '/app/nutrition/diary',
  challenges: '/app/challenges',
  challenge: (id: string) => `/app/challenges/${encodeURIComponent(id)}`,
  dailyChallenge: (id: string) => `/app/daily-challenges/${encodeURIComponent(id)}`,
  messages: '/app/messages',
  notifications: '/app/notifications',
  profileNotifications: '/app/profile#notificaciones',
} as const;

export const coachRoutes = {
  dashboard: '/coach/dashboard',
  foodReviews: '/coach/food-reviews',
  messages: '/coach/messages',
  messageThread: (userId: string) => `/coach/messages/${encodeURIComponent(userId)}`,
} as const;
