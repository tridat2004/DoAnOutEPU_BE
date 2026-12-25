export const NotificationType = {
  TASK_ASSIGNED: 'task_assigned',
  TASK_DEADLINE_CHANGED: 'task_deadline_changed',
  TASK_DUE_SOON: 'task_due_soon',
  TASK_OVERDUE: 'task_overdue',
  TASK_COMPLETED: 'task_completed',
  TASK_MENTIONED: 'task_mentioned',
  TASK_COMMENTED: 'task_commented',
  PROJECT_INVITATION_ACCEPTED: 'project_invitation_accepted',
  PROJECT_MEMBER_ADDED: 'project_member_added',
} as const;

export type NotificationTypeValue =
  (typeof NotificationType)[keyof typeof NotificationType];