import { HttpException, HttpStatus } from '@nestjs/common';
import { ValidationError } from 'class-validator';

export interface AppErrorDefinition {
  statusCode: number;
  error: string;
  message: string;
}

export interface AppErrorBody {
  message: string;
  error: string;
  data: unknown;
}

export interface AppErrorResponse extends AppErrorBody {
  status_code: number;
}

export interface ValidationIssue {
  field: string;
  messages: string[];
}

type HttpExceptionResponseBody =
  | string
  | {
      message?: string | string[];
      error?: string;
      data?: unknown;
    };

export const APP_ERROR_DEFINITIONS = {
  common: {
    validation: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'VALIDATION_ERROR',
      message: 'The submitted data is not valid',
    },
    notFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'NOT_FOUND',
      message: 'Not found',
    },
    tooManyRequests: {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'TOO_MANY_REQUESTS',
      message: 'Too many requests. Wait a minute and try again.',
    },
    tooManyAiRequests: {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'TOO_MANY_AI_REQUESTS',
      message: 'You have used the AI too often. Wait a minute and try again.',
    },
    internalServerError: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Something went wrong on the server',
    },
  },
  auth: {
    invalidCredentials: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'INVALID_CREDENTIALS',
      message: 'Incorrect email or password',
    },
    tooManyLoginAttempts: {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'TOO_MANY_LOGIN_ATTEMPTS',
      message: 'Too many failed sign-in attempts. Try again later.',
    },
    accountDisabled: {
      statusCode: HttpStatus.FORBIDDEN,
      error: 'ACCOUNT_DISABLED',
      message: 'This account is suspended',
    },
    accessTokenMissing: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'ACCESS_TOKEN_MISSING',
      message: 'Access token is missing',
    },
    invalidAccessToken: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'INVALID_ACCESS_TOKEN',
      message: 'Access token is invalid or has expired',
    },
    refreshTokenMissing: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'REFRESH_TOKEN_MISSING',
      message: 'Refresh token is missing',
    },
    refreshSecretNotConfigured: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'REFRESH_SECRET_NOT_CONFIGURED',
      message: 'JWT_REFRESH_SECRET is not configured',
    },
    invalidRefreshToken: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'INVALID_REFRESH_TOKEN',
      message: 'Refresh token is invalid or has expired',
    },
    invalidTokenType: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'INVALID_TOKEN_TYPE',
      message: 'Wrong token type',
    },
    invalidRefreshPayload: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'INVALID_REFRESH_PAYLOAD',
      message: 'Refresh token payload is not valid',
    },
    userNotFound: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'AUTH_USER_NOT_FOUND',
      message: 'User not found',
    },
    refreshSessionNotFound: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'REFRESH_SESSION_NOT_FOUND',
      message: 'This session no longer exists',
    },
    invalidRefreshSession: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'INVALID_REFRESH_SESSION',
      message: 'Session data is not valid',
    },
    refreshTokenMismatch: {
      statusCode: HttpStatus.UNAUTHORIZED,
      error: 'REFRESH_TOKEN_MISMATCH',
      message: 'Refresh token does not match or was already used',
    },
    loginSessionCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'LOGIN_SESSION_CREATION_FAILED',
      message: 'Unable to create a session',
    },
    usernameAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'USERNAME_ALREADY_EXISTS',
      message: 'This username is already taken',
    },
    emailAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'EMAIL_ALREADY_EXISTS',
      message: 'This email is already in use',
    },
    currentPasswordIncorrect: {
      // Not 401: the web client would treat that as an expired session and retry.
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'CURRENT_PASSWORD_INCORRECT',
      message: 'The current password is incorrect',
    },
    passwordUnchanged: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'PASSWORD_UNCHANGED',
      message: 'The new password must be different from the current one',
    },
    passwordResetInvalid: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'PASSWORD_RESET_INVALID',
      message: 'This password reset link is invalid or has expired',
    },
    passwordHashFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PASSWORD_HASH_FAILED',
      message: 'Unable to process the password',
    },
    accountCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'ACCOUNT_CREATION_FAILED',
      message: 'Unable to create the account',
    },
    accountUpdateFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'ACCOUNT_UPDATE_FAILED',
      message: 'Unable to update the account',
    },
    forbidden: {
      statusCode: HttpStatus.FORBIDDEN,
      error: 'AUTH_FORBIDDEN',
      message: 'You do not have access to this',
    },
  },
  project: {
    authRequired: {
      statusCode: HttpStatus.FORBIDDEN,
      error: 'AUTH_REQUIRED',
      message: 'You are not signed in',
    },
    projectIdMissing: {
      statusCode: HttpStatus.FORBIDDEN,
      error: 'PROJECT_ID_MISSING',
      message: 'Unable to check permissions without a project ID',
    },
    membershipRequired: {
      statusCode: HttpStatus.FORBIDDEN,
      error: 'PROJECT_MEMBERSHIP_REQUIRED',
      message: 'You are not a member of this project',
    },
    permissionDenied: {
      statusCode: HttpStatus.FORBIDDEN,
      error: 'PROJECT_PERMISSION_DENIED',
      message: 'You do not have permission to do this',
    },

    projectKeyAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'PROJECT_KEY_ALREADY_EXISTS',
      message: 'This project key is already in use',
    },
    projectArchived: {
      statusCode: HttpStatus.FORBIDDEN,
      error: 'PROJECT_ARCHIVED',
      message: 'This project is archived. Only an admin can change it.',
    },
    projectNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'PROJECT_NOT_FOUND',
      message: 'Project not found',
    },
    adminRoleNotSeeded: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_ADMIN_ROLE_NOT_SEEDED',
      message: 'The admin role is missing. Seed the roles first.',
    },
    projectCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_CREATION_FAILED',
      message: 'Unable to create the project',
    },
    projectUpdateFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_UPDATE_FAILED',
      message: 'Unable to update the project',
    },
    projectDeleteFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_DELETE_FAILED',
      message: 'Unable to delete the project',
    },
    projectRestoreFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_RESTORE_FAILED',
      message: 'Unable to restore the project',
    },
    projectListLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_LIST_LOAD_FAILED',
      message: 'Unable to load projects',
    },
    projectUpdatePayloadEmpty: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'PROJECT_UPDATE_PAYLOAD_EMPTY',
      message: 'There is nothing to update',
    },
    memberAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'PROJECT_MEMBER_ALREADY_EXISTS',
      message: 'This person is already in the project',
    },
    memberNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'PROJECT_MEMBER_NOT_FOUND',
      message: 'This person is not in the project',
    },
    roleNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'PROJECT_ROLE_NOT_FOUND',
      message: 'Role not found',
    },
    ownerRemovalNotAllowed: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'PROJECT_OWNER_REMOVAL_NOT_ALLOWED',
      message: 'The project owner cannot be removed',
    },
    ownerRoleChangeNotAllowed: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'PROJECT_OWNER_ROLE_CHANGE_NOT_ALLOWED',
      message: 'The role of the project owner cannot be changed',
    },
    memberCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_MEMBER_CREATION_FAILED',
      message: 'Unable to add the member',
    },
    memberRoleUpdateFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_MEMBER_ROLE_UPDATE_FAILED',
      message: 'Unable to change the role',
    },
    memberDeletionFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PROJECT_MEMBER_DELETION_FAILED',
      message: 'Unable to remove the member',
    },
  },
  task: {
    taskListLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_LIST_LOAD_FAILED',
      message: 'Unable to load tasks',
    },
    taskNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'TASK_NOT_FOUND',
      message: 'Task not found',
    },
    taskTypeNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'TASK_TYPE_NOT_FOUND',
      message: 'Task type not found',
    },
    taskStatusNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'TASK_STATUS_NOT_FOUND',
      message: 'Task status not found',
    },
    priorityNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'TASK_PRIORITY_NOT_FOUND',
      message: 'Priority not found',
    },
    assigneeNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'TASK_ASSIGNEE_NOT_FOUND',
      message: 'Assignee not found',
    },
    assigneeNotInProject: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'TASK_ASSIGNEE_NOT_IN_PROJECT',
      message: 'The assignee is not in this project',
    },
    assigneeDisabled: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'TASK_ASSIGNEE_DISABLED',
      message: 'The account of the assignee is suspended',
    },
    parentTaskNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'PARENT_TASK_NOT_FOUND',
      message: 'Parent task not found',
    },
    parentTaskDifferentProject: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'PARENT_TASK_DIFFERENT_PROJECT',
      message: 'The parent task belongs to another project',
    },
    invalidParentTask: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'INVALID_PARENT_TASK',
      message: 'A task cannot be its own parent',
    },
    taskCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_CREATION_FAILED',
      message: 'Unable to create the task',
    },
    taskDescriptionChanged: {
      statusCode: HttpStatus.CONFLICT,
      error: 'TASK_DESCRIPTION_CHANGED',
      message: 'Someone else changed this description while you were editing it',
    },
    taskUpdateFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_UPDATE_FAILED',
      message: 'Unable to update the task',
    },
    taskDeleteFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_DELETE_FAILED',
      message: 'Unable to delete the task',
    },
    taskRestoreFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_RESTORE_FAILED',
      message: 'Unable to restore the task',
    },
    taskUpdatePayloadEmpty: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'TASK_UPDATE_PAYLOAD_EMPTY',
      message: 'There is nothing to update',
    },
    boardLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'BOARD_LOAD_FAILED',
      message: 'Unable to load the board',
    },
    boardNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'BOARD_NOT_FOUND',
      message: 'Board not found in this project',
    },
    boardAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'BOARD_ALREADY_EXISTS',
      message: 'This project already has a board with this name',
    },
    boardMustRemain: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'BOARD_MUST_REMAIN',
      message: 'A project must keep at least one board',
    },
    boardNotEmpty: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'BOARD_NOT_EMPTY',
      message: 'Move or delete all tasks before deleting the board',
    },
    boardColumnNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'BOARD_COLUMN_NOT_FOUND',
      message: 'Column not found in this board',
    },
    boardColumnAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'BOARD_COLUMN_ALREADY_EXISTS',
      message: 'This board already has a column with this name',
    },
    boardColumnMustRemain: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'BOARD_COLUMN_MUST_REMAIN',
      message: 'A board must keep at least one column',
    },
    boardColumnNotEmpty: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'BOARD_COLUMN_NOT_EMPTY',
      message: 'Move the tasks to another column before deleting this one',
    },
    boardColumnWipLimitReached: {
      statusCode: HttpStatus.CONFLICT,
      error: 'BOARD_COLUMN_WIP_LIMIT_REACHED',
      message: 'This column has reached its WIP limit',
    },
    boardUpdateFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'BOARD_UPDATE_FAILED',
      message: 'Unable to update the board or column',
    },
    taskStatusUpdateFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_STATUS_UPDATE_FAILED',
      message: 'Unable to change the task status',
    },
    commentNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'TASK_COMMENT_NOT_FOUND',
      message: 'Comment not found',
    },
    commentCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_COMMENT_CREATION_FAILED',
      message: 'Unable to add the comment',
    },
    commentUpdateFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_COMMENT_UPDATE_FAILED',
      message: 'Unable to update the comment',
    },
    commentDeletionFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_COMMENT_DELETION_FAILED',
      message: 'Unable to delete the comment',
    },
    historyLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_HISTORY_LOAD_FAILED',
      message: 'Unable to load the task history',
    },
    historyCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_HISTORY_CREATION_FAILED',
      message: 'Unable to record the task history',
    },
    taskTypeAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'TASK_TYPE_ALREADY_EXISTS',
      message: 'This task type already exists',
    },
    taskStatusAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'TASK_STATUS_ALREADY_EXISTS',
      message: 'This task status already exists',
    },
    priorityAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'PRIORITY_ALREADY_EXISTS',
      message: 'This priority already exists',
    },
    taskTypeCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_TYPE_CREATION_FAILED',
      message: 'Unable to create the task type',
    },
    taskStatusCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'TASK_STATUS_CREATION_FAILED',
      message: 'Unable to create the task status',
    },
    priorityCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'PRIORITY_CREATION_FAILED',
      message: 'Unable to create the priority',
    },
  },
  aiAssignment: {
    skillNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'AI_SKILL_NOT_FOUND',
      message: 'Skill not found',
    },
    skillAlreadyExists: {
      statusCode: HttpStatus.CONFLICT,
      error: 'AI_SKILL_ALREADY_EXISTS',
      message: 'This person already has this skill',
    },
    skillCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_SKILL_CREATION_FAILED',
      message: 'Unable to add the skill',
    },
    skillUpdateFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_SKILL_UPDATE_FAILED',
      message: 'Unable to update the skill',
    },
    skillDeletionFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_SKILL_DELETION_FAILED',
      message: 'Unable to delete the skill',
    },
    recommendationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_RECOMMENDATION_FAILED',
      message: 'Unable to suggest an assignee',
    },
    recommendationLogFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_RECOMMENDATION_LOG_FAILED',
      message: 'Unable to save the suggestion',
    },
    noCandidates: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'AI_NO_CANDIDATES',
      message: 'There are no candidates to suggest',
    },
    aiServiceCallFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_SERVICE_CALL_FAILED',
      message: 'Unable to reach the AI service',
    },
    invalidRecommendation: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_INVALID_RECOMMENDATION',
      message: 'The AI returned an unusable suggestion',
    },
    recommendationNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'AI_RECOMMENDATION_NOT_FOUND',
      message: 'There is no suggestion for this task',
    },
    recommendationUserInvalid: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'AI_RECOMMENDATION_USER_INVALID',
      message: 'The suggested person is no longer in the project',
    },
    recommendationLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_RECOMMENDATION_LOAD_FAILED',
      message: 'Unable to load suggestions',
    },
    aiAssignFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_ASSIGN_FAILED',
      message: 'Unable to apply the suggestion',
    },
    projectSummaryFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_PROJECT_SUMMARY_FAILED',
      message: 'The AI could not create the project summary',
    },
    projectSummaryInvalid: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_PROJECT_SUMMARY_INVALID',
      message: 'The AI returned an unusable project summary',
    },
    projectRiskSummaryFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_PROJECT_RISK_SUMMARY_FAILED',
      message: 'The AI could not create the risk summary',
    },
    projectRiskSummaryInvalid: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_PROJECT_RISK_SUMMARY_INVALID',
      message: 'The AI returned an unusable risk summary',
    },
    taskRiskFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_TASK_RISK_FAILED',
      message: 'The AI could not analyze the task risk',
    },
    taskRiskInvalid: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'AI_TASK_RISK_INVALID',
      message: 'The AI returned an unusable task risk result',
    },
  },
  skillCatalog: {
    notFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'SKILL_NOT_FOUND',
      message: 'Skill not found',
    },
    invalidName: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'SKILL_INVALID_NAME',
      message: 'Skill names must be 2-60 characters of letters, digits and . + # / & ( ) - _',
    },
    nameTaken: {
      statusCode: HttpStatus.CONFLICT,
      error: 'SKILL_NAME_TAKEN',
      message: 'Another skill already uses this name or alias',
    },
    tooMany: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'SKILL_TOO_MANY',
      message: 'Too many new skills in one request',
    },
    dailyLimit: {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'SKILL_DAILY_LIMIT',
      message: 'You have added many new skills today. Ask an admin to add the rest.',
    },
    mergeSelf: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'SKILL_MERGE_SELF',
      message: 'Choose a different skill to merge into',
    },
    inUse: {
      statusCode: HttpStatus.CONFLICT,
      error: 'SKILL_IN_USE',
      message: 'This skill is in use. Merge it into another skill instead of deleting it.',
    },
  },
  skillImport: {
    notConfigured: {
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      error: 'SKILL_IMPORT_NOT_CONFIGURED',
      message: 'AI skill import is not available. You can add skills manually.',
    },
    unavailable: {
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      error: 'SKILL_IMPORT_UNAVAILABLE',
      message: 'AI skill import is unavailable. You can add skills manually.',
    },
    busy: {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'SKILL_IMPORT_BUSY',
      message: 'AI skill import is busy. Try again later.',
    },
    timeout: {
      statusCode: HttpStatus.GATEWAY_TIMEOUT,
      error: 'SKILL_IMPORT_TIMEOUT',
      message: 'Skill import timed out. Try a shorter CV or paste the text instead.',
    },
    invalidResult: {
      statusCode: HttpStatus.BAD_GATEWAY,
      error: 'SKILL_IMPORT_INVALID_RESULT',
      message: 'AI returned unusable suggestions. Try again or add skills manually.',
    },
    invalidFile: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'SKILL_IMPORT_INVALID_FILE',
      message: 'Choose a PDF, DOCX or TXT file up to 5 MB.',
    },
    unreadableCv: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'SKILL_IMPORT_UNREADABLE_CV',
      message: 'Unable to read this CV. Paste the text instead.',
    },
  },
  sprintAgent: {
    notConfigured: {
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      error: 'SPRINT_AGENT_NOT_CONFIGURED',
      message: 'The AI planning agent is not configured.',
    },
    unavailable: {
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      error: 'SPRINT_AGENT_UNAVAILABLE',
      message: 'The AI planning agent is unavailable. Try again later.',
    },
    busy: {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'SPRINT_AGENT_BUSY',
      message: 'The AI planning agent is busy. Try again in a minute.',
    },
    timeout: {
      statusCode: HttpStatus.GATEWAY_TIMEOUT,
      error: 'SPRINT_AGENT_TIMEOUT',
      message: 'The AI planning agent took too long. Try fewer tasks.',
    },
    invalidResult: {
      statusCode: HttpStatus.BAD_GATEWAY,
      error: 'SPRINT_AGENT_INVALID_RESULT',
      message: 'The AI planning agent returned an unusable plan. Try again.',
    },
    noTasks: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'SPRINT_AGENT_NO_TASKS',
      message: 'Choose at least one open task in this project.',
    },
    noMembers: {
      statusCode: HttpStatus.BAD_REQUEST,
      error: 'SPRINT_AGENT_NO_MEMBERS',
      message: 'This project has no active members who can take tasks.',
    },
  },
  label: {
    notFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'LABEL_NOT_FOUND',
      message: 'Label not found in this project',
    },
    nameTaken: {
      statusCode: HttpStatus.CONFLICT,
      error: 'LABEL_NAME_TAKEN',
      message: 'This project already has a label with this name',
    },
    tooMany: {
      statusCode: HttpStatus.CONFLICT,
      error: 'LABEL_TOO_MANY',
      message: 'This project has too many labels. Delete one you no longer use.',
    },
  },
  checklist: {
    itemNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'CHECKLIST_ITEM_NOT_FOUND',
      message: 'This checklist item no longer exists',
    },
    tooMany: {
      statusCode: HttpStatus.CONFLICT,
      error: 'CHECKLIST_TOO_MANY',
      message: 'This checklist is full. Split the work into more tasks.',
    },
  },
  notification: {
    notificationNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'NOTIFICATION_NOT_FOUND',
      message: 'Notification not found',
    },
    notificationLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'NOTIFICATION_LOAD_FAILED',
      message: 'Unable to load notifications',
    },
    notificationCreationFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'NOTIFICATION_CREATION_FAILED',
      message: 'Unable to create the notification',
    },
    notificationReadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'NOTIFICATION_READ_FAILED',
      message: 'Unable to update the notification',
    },
    notificationDeleteFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'NOTIFICATION_DELETE_FAILED',
      message: 'Unable to delete the notification',
    },
  },
  dashboard: {
    dashboardLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'DASHBOARD_LOAD_FAILED',
      message: 'Unable to load the dashboard',
    },
  },
  users: {
    userNotFound: {
      statusCode: HttpStatus.NOT_FOUND,
      error: 'USER_NOT_FOUND',
      message: 'User not found',
    },
    userLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'USER_LOAD_FAILED',
      message: 'Unable to load users',
    },
    lastAdmin: {
      statusCode: HttpStatus.CONFLICT,
      error: 'LAST_ADMIN',
      message: 'This is the only active admin left. Make someone else an admin first.',
    },
  },
  invitation: {
    alreadyPending: {
      statusCode: HttpStatus.CONFLICT,
      error: 'INVITATION_ALREADY_PENDING',
      message:
        'This email already has a pending invitation to this project. Revoke it first to send a new one.',
    },
    dailyLimit: {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'INVITATION_DAILY_LIMIT',
      message: 'You have reached the daily limit of invitations. Try again tomorrow.',
    },
    recipientDailyLimit: {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      error: 'INVITATION_RECIPIENT_LIMIT',
      message: 'This email has been invited too many times today. Try again tomorrow.',
    },
  },
  roles: {
    roleLoadFailed: {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'ROLE_LOAD_FAILED',
      message: 'Unable to load roles',
    },
  },
  activity: {
    activityCreateFailed: {
      statusCode: 500,
      error: 'ACTIVITY_CREATE_FAILED',
      message: 'Unable to record the activity',
    },
    activityListFailed: {
      statusCode: 500,
      error: 'ACTIVITY_LIST_FAILED',
      message: 'Unable to load activity',
    },
    projectActivityListFailed: {
      statusCode: 500,
      error: 'PROJECT_ACTIVITY_LIST_FAILED',
      message: 'Unable to load the project activity',
    },
  },
} as const satisfies Record<string, Record<string, AppErrorDefinition>>;

export class AppException extends HttpException {
  readonly code: string;
  readonly data: unknown;

  constructor(definition: AppErrorDefinition, options: { message?: string; data?: unknown } = {}) {
    const body = createErrorBody(
      options.message ?? definition.message,
      definition.error,
      options.data,
    );

    super(body, definition.statusCode);
    this.code = definition.error;
    this.data = body.data;
  }

  /** Keeps the original error for the server log. It is never sent to the client. */
  causedBy(error: unknown) {
    this.cause = error;
    return this;
  }
}

export const AppErrors = {
  common: {
    validation: (errors: ValidationError[]) =>
      new AppException(APP_ERROR_DEFINITIONS.common.validation, {
        data: flattenValidationErrors(errors),
      }),
    validationMessages: (messages: string[]) =>
      new AppException(APP_ERROR_DEFINITIONS.common.validation, {
        data: messages.map((message) => ({
          field: 'request',
          messages: [message],
        })),
      }),
    notFound: (message?: string) =>
      new AppException(APP_ERROR_DEFINITIONS.common.notFound, { message }),
    tooManyRequests: () => new AppException(APP_ERROR_DEFINITIONS.common.tooManyRequests),
    tooManyAiRequests: () => new AppException(APP_ERROR_DEFINITIONS.common.tooManyAiRequests),
    internalServerError: (message?: string) =>
      new AppException(APP_ERROR_DEFINITIONS.common.internalServerError, { message }),
  },
  auth: {
    invalidCredentials: () => new AppException(APP_ERROR_DEFINITIONS.auth.invalidCredentials),
    tooManyLoginAttempts: () => new AppException(APP_ERROR_DEFINITIONS.auth.tooManyLoginAttempts),
    accountDisabled: () => new AppException(APP_ERROR_DEFINITIONS.auth.accountDisabled),
    accessTokenMissing: () => new AppException(APP_ERROR_DEFINITIONS.auth.accessTokenMissing),
    invalidAccessToken: () => new AppException(APP_ERROR_DEFINITIONS.auth.invalidAccessToken),
    refreshTokenMissing: () => new AppException(APP_ERROR_DEFINITIONS.auth.refreshTokenMissing),
    refreshSecretNotConfigured: () =>
      new AppException(APP_ERROR_DEFINITIONS.auth.refreshSecretNotConfigured),
    invalidRefreshToken: () => new AppException(APP_ERROR_DEFINITIONS.auth.invalidRefreshToken),
    invalidTokenType: () => new AppException(APP_ERROR_DEFINITIONS.auth.invalidTokenType),
    invalidRefreshPayload: () => new AppException(APP_ERROR_DEFINITIONS.auth.invalidRefreshPayload),
    userNotFound: () => new AppException(APP_ERROR_DEFINITIONS.auth.userNotFound),
    refreshSessionNotFound: () =>
      new AppException(APP_ERROR_DEFINITIONS.auth.refreshSessionNotFound),
    invalidRefreshSession: () => new AppException(APP_ERROR_DEFINITIONS.auth.invalidRefreshSession),
    refreshTokenMismatch: () => new AppException(APP_ERROR_DEFINITIONS.auth.refreshTokenMismatch),
    loginSessionCreationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.auth.loginSessionCreationFailed),
    usernameAlreadyExists: () => new AppException(APP_ERROR_DEFINITIONS.auth.usernameAlreadyExists),
    emailAlreadyExists: () => new AppException(APP_ERROR_DEFINITIONS.auth.emailAlreadyExists),
    currentPasswordIncorrect: () =>
      new AppException(APP_ERROR_DEFINITIONS.auth.currentPasswordIncorrect),
    passwordUnchanged: () => new AppException(APP_ERROR_DEFINITIONS.auth.passwordUnchanged),
    passwordResetInvalid: () => new AppException(APP_ERROR_DEFINITIONS.auth.passwordResetInvalid),
    passwordHashFailed: () => new AppException(APP_ERROR_DEFINITIONS.auth.passwordHashFailed),
    accountCreationFailed: () => new AppException(APP_ERROR_DEFINITIONS.auth.accountCreationFailed),
    accountUpdateFailed: () => new AppException(APP_ERROR_DEFINITIONS.auth.accountUpdateFailed),
    forbidden: () => new AppException(APP_ERROR_DEFINITIONS.auth.forbidden),
  },
  project: {
    authRequired: () => new AppException(APP_ERROR_DEFINITIONS.project.authRequired),
    projectIdMissing: () => new AppException(APP_ERROR_DEFINITIONS.project.projectIdMissing),
    membershipRequired: () => new AppException(APP_ERROR_DEFINITIONS.project.membershipRequired),
    permissionDenied: () => new AppException(APP_ERROR_DEFINITIONS.project.permissionDenied),
    projectArchived: () => new AppException(APP_ERROR_DEFINITIONS.project.projectArchived),

    projectKeyAlreadyExists: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.projectKeyAlreadyExists),
    projectNotFound: () => new AppException(APP_ERROR_DEFINITIONS.project.projectNotFound),
    adminRoleNotSeeded: () => new AppException(APP_ERROR_DEFINITIONS.project.adminRoleNotSeeded),
    projectCreationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.projectCreationFailed),
    projectUpdateFailed: () => new AppException(APP_ERROR_DEFINITIONS.project.projectUpdateFailed),
    projectDeleteFailed: () => new AppException(APP_ERROR_DEFINITIONS.project.projectDeleteFailed),
    projectRestoreFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.projectRestoreFailed),
    projectListLoadFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.projectListLoadFailed),
    projectUpdatePayloadEmpty: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.projectUpdatePayloadEmpty),
    memberAlreadyExists: () => new AppException(APP_ERROR_DEFINITIONS.project.memberAlreadyExists),
    memberNotFound: () => new AppException(APP_ERROR_DEFINITIONS.project.memberNotFound),
    roleNotFound: () => new AppException(APP_ERROR_DEFINITIONS.project.roleNotFound),
    ownerRemovalNotAllowed: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.ownerRemovalNotAllowed),
    ownerRoleChangeNotAllowed: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.ownerRoleChangeNotAllowed),
    memberCreationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.memberCreationFailed),
    memberRoleUpdateFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.memberRoleUpdateFailed),
    memberDeletionFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.project.memberDeletionFailed),
  },
  task: {
    taskNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.taskNotFound),
    taskTypeNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.taskTypeNotFound),
    taskStatusNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.taskStatusNotFound),
    priorityNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.priorityNotFound),
    assigneeNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.assigneeNotFound),
    assigneeNotInProject: () => new AppException(APP_ERROR_DEFINITIONS.task.assigneeNotInProject),
    assigneeDisabled: () => new AppException(APP_ERROR_DEFINITIONS.task.assigneeDisabled),
    parentTaskNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.parentTaskNotFound),
    parentTaskDifferentProject: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.parentTaskDifferentProject),
    invalidParentTask: () => new AppException(APP_ERROR_DEFINITIONS.task.invalidParentTask),
    taskCreationFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.taskCreationFailed),
    taskDescriptionChanged: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.taskDescriptionChanged),
    taskUpdateFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.taskUpdateFailed),
    taskDeleteFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.taskDeleteFailed),
    taskRestoreFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.taskRestoreFailed),
    taskUpdatePayloadEmpty: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.taskUpdatePayloadEmpty),
    boardLoadFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.boardLoadFailed),
    boardNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.boardNotFound),
    boardAlreadyExists: () => new AppException(APP_ERROR_DEFINITIONS.task.boardAlreadyExists),
    boardMustRemain: () => new AppException(APP_ERROR_DEFINITIONS.task.boardMustRemain),
    boardNotEmpty: () => new AppException(APP_ERROR_DEFINITIONS.task.boardNotEmpty),
    boardColumnNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.boardColumnNotFound),
    boardColumnAlreadyExists: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.boardColumnAlreadyExists),
    boardColumnMustRemain: () => new AppException(APP_ERROR_DEFINITIONS.task.boardColumnMustRemain),
    boardColumnNotEmpty: () => new AppException(APP_ERROR_DEFINITIONS.task.boardColumnNotEmpty),
    boardColumnWipLimitReached: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.boardColumnWipLimitReached),
    boardUpdateFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.boardUpdateFailed),
    taskStatusUpdateFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.taskStatusUpdateFailed),
    commentNotFound: () => new AppException(APP_ERROR_DEFINITIONS.task.commentNotFound),
    commentCreationFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.commentCreationFailed),
    commentUpdateFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.commentUpdateFailed),
    commentDeletionFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.commentDeletionFailed),
    historyLoadFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.historyLoadFailed),
    historyCreationFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.historyCreationFailed),
    taskTypeAlreadyExists: () => new AppException(APP_ERROR_DEFINITIONS.task.taskTypeAlreadyExists),
    taskStatusAlreadyExists: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.taskStatusAlreadyExists),
    priorityAlreadyExists: () => new AppException(APP_ERROR_DEFINITIONS.task.priorityAlreadyExists),
    taskTypeCreationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.taskTypeCreationFailed),
    taskStatusCreationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.taskStatusCreationFailed),
    priorityCreationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.task.priorityCreationFailed),
    taskListLoadFailed: () => new AppException(APP_ERROR_DEFINITIONS.task.taskListLoadFailed),
  },
  aiAssignment: {
    skillNotFound: () => new AppException(APP_ERROR_DEFINITIONS.aiAssignment.skillNotFound),
    skillAlreadyExists: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.skillAlreadyExists),
    skillCreationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.skillCreationFailed),
    skillUpdateFailed: () => new AppException(APP_ERROR_DEFINITIONS.aiAssignment.skillUpdateFailed),
    skillDeletionFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.skillDeletionFailed),
    recommendationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.recommendationFailed),
    recommendationLogFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.recommendationLogFailed),
    noCandidates: () => new AppException(APP_ERROR_DEFINITIONS.aiAssignment.noCandidates),
    aiServiceCallFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.aiServiceCallFailed),
    invalidRecommendation: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.invalidRecommendation),
    recommendationNotFound: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.recommendationNotFound),
    recommendationUserInvalid: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.recommendationUserInvalid),
    recommendationLoadFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.recommendationLoadFailed),
    aiAssignFailed: () => new AppException(APP_ERROR_DEFINITIONS.aiAssignment.aiAssignFailed),
    projectSummaryFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.projectSummaryFailed),
    projectSummaryInvalid: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.projectSummaryInvalid),
    projectRiskSummaryFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.projectRiskSummaryFailed),
    projectRiskSummaryInvalid: () =>
      new AppException(APP_ERROR_DEFINITIONS.aiAssignment.projectRiskSummaryInvalid),
    taskRiskFailed: () => new AppException(APP_ERROR_DEFINITIONS.aiAssignment.taskRiskFailed),
    taskRiskInvalid: () => new AppException(APP_ERROR_DEFINITIONS.aiAssignment.taskRiskInvalid),
  },
  skillCatalog: {
    notFound: () => new AppException(APP_ERROR_DEFINITIONS.skillCatalog.notFound),
    invalidName: () => new AppException(APP_ERROR_DEFINITIONS.skillCatalog.invalidName),
    nameTaken: () => new AppException(APP_ERROR_DEFINITIONS.skillCatalog.nameTaken),
    tooMany: () => new AppException(APP_ERROR_DEFINITIONS.skillCatalog.tooMany),
    dailyLimit: () => new AppException(APP_ERROR_DEFINITIONS.skillCatalog.dailyLimit),
    mergeSelf: () => new AppException(APP_ERROR_DEFINITIONS.skillCatalog.mergeSelf),
    inUse: () => new AppException(APP_ERROR_DEFINITIONS.skillCatalog.inUse),
  },
  skillImport: {
    notConfigured: () => new AppException(APP_ERROR_DEFINITIONS.skillImport.notConfigured),
    unavailable: () => new AppException(APP_ERROR_DEFINITIONS.skillImport.unavailable),
    busy: () => new AppException(APP_ERROR_DEFINITIONS.skillImport.busy),
    timeout: () => new AppException(APP_ERROR_DEFINITIONS.skillImport.timeout),
    invalidResult: () => new AppException(APP_ERROR_DEFINITIONS.skillImport.invalidResult),
    invalidFile: () => new AppException(APP_ERROR_DEFINITIONS.skillImport.invalidFile),
    /** `message` must come from a server-side allowlist, never from upstream text. */
    unreadableCv: (message?: string) =>
      new AppException(APP_ERROR_DEFINITIONS.skillImport.unreadableCv, { message }),
  },
  sprintAgent: {
    notConfigured: () => new AppException(APP_ERROR_DEFINITIONS.sprintAgent.notConfigured),
    unavailable: () => new AppException(APP_ERROR_DEFINITIONS.sprintAgent.unavailable),
    busy: () => new AppException(APP_ERROR_DEFINITIONS.sprintAgent.busy),
    timeout: () => new AppException(APP_ERROR_DEFINITIONS.sprintAgent.timeout),
    invalidResult: () => new AppException(APP_ERROR_DEFINITIONS.sprintAgent.invalidResult),
    noTasks: () => new AppException(APP_ERROR_DEFINITIONS.sprintAgent.noTasks),
    noMembers: () => new AppException(APP_ERROR_DEFINITIONS.sprintAgent.noMembers),
  },
  label: {
    notFound: () => new AppException(APP_ERROR_DEFINITIONS.label.notFound),
    nameTaken: () => new AppException(APP_ERROR_DEFINITIONS.label.nameTaken),
    tooMany: () => new AppException(APP_ERROR_DEFINITIONS.label.tooMany),
  },
  checklist: {
    itemNotFound: () => new AppException(APP_ERROR_DEFINITIONS.checklist.itemNotFound),
    tooMany: () => new AppException(APP_ERROR_DEFINITIONS.checklist.tooMany),
  },
  notification: {
    notificationNotFound: () =>
      new AppException(APP_ERROR_DEFINITIONS.notification.notificationNotFound),
    notificationLoadFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.notification.notificationLoadFailed),
    notificationCreationFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.notification.notificationCreationFailed),
    notificationReadFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.notification.notificationReadFailed),
    notificationDeleteFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.notification.notificationDeleteFailed),
  },
  dashboard: {
    dashboardLoadFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.dashboard.dashboardLoadFailed),
  },
  users: {
    userNotFound: () => new AppException(APP_ERROR_DEFINITIONS.users.userNotFound),
    userLoadFailed: () => new AppException(APP_ERROR_DEFINITIONS.users.userLoadFailed),
    lastAdmin: () => new AppException(APP_ERROR_DEFINITIONS.users.lastAdmin),
  },
  invitation: {
    alreadyPending: () => new AppException(APP_ERROR_DEFINITIONS.invitation.alreadyPending),
    dailyLimit: () => new AppException(APP_ERROR_DEFINITIONS.invitation.dailyLimit),
    recipientDailyLimit: () =>
      new AppException(APP_ERROR_DEFINITIONS.invitation.recipientDailyLimit),
  },
  roles: {
    roleLoadFailed: () => new AppException(APP_ERROR_DEFINITIONS.roles.roleLoadFailed),
  },
  activity: {
    activityCreateFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.activity.activityCreateFailed),
    activityListFailed: () => new AppException(APP_ERROR_DEFINITIONS.activity.activityListFailed),
    projectActivityListFailed: () =>
      new AppException(APP_ERROR_DEFINITIONS.activity.projectActivityListFailed),
  },
} as const;

export function buildErrorResponse(statusCode: number, body: AppErrorBody): AppErrorResponse {
  return {
    status_code: statusCode,
    message: body.message,
    error: body.error,
    data: body.data ?? null,
  };
}

export function fromAppException(exception: AppException): AppErrorResponse {
  return buildErrorResponse(exception.getStatus(), exception.getResponse() as AppErrorBody);
}

export function normalizeHttpException(exception: HttpException): AppErrorResponse {
  const status = exception.getStatus();
  const response = exception.getResponse() as HttpExceptionResponseBody;

  if (typeof response === 'string') {
    return buildErrorResponse(status, {
      message: response,
      error: getHttpErrorCode(status, response),
      data: null,
    });
  }

  if (Array.isArray(response?.message)) {
    return fromAppException(AppErrors.common.validationMessages(response.message));
  }

  const message =
    typeof response?.message === 'string' ? response.message : getDefaultHttpMessage(status);

  return buildErrorResponse(status, {
    message,
    error: getHttpErrorCode(status, response?.error),
    data: response?.data ?? null,
  });
}

function createErrorBody(message: string, error: string, data: unknown = null): AppErrorBody {
  return {
    message,
    error,
    data: data ?? null,
  };
}

function flattenValidationErrors(errors: ValidationError[], parentPath = ''): ValidationIssue[] {
  return errors.flatMap((error) => {
    const field = parentPath ? `${parentPath}.${error.property}` : error.property;
    const issues: ValidationIssue[] = [];

    if (error.constraints) {
      issues.push({
        field,
        messages: Object.values(error.constraints),
      });
    }

    if (error.children?.length) {
      issues.push(...flattenValidationErrors(error.children, field));
    }

    return issues;
  });
}

function getDefaultHttpMessage(status: number): string {
  switch (status as HttpStatus) {
    case HttpStatus.NOT_FOUND:
      return APP_ERROR_DEFINITIONS.common.notFound.message;
    case HttpStatus.INTERNAL_SERVER_ERROR:
      return APP_ERROR_DEFINITIONS.common.internalServerError.message;
    default:
      return 'HTTP error';
  }
}

function getHttpErrorCode(status: number, rawError?: string): string {
  const normalized = normalizeErrorCode(rawError);
  if (normalized) {
    return normalized;
  }

  switch (status as HttpStatus) {
    case HttpStatus.BAD_REQUEST:
      return 'BAD_REQUEST';
    case HttpStatus.UNAUTHORIZED:
      return 'UNAUTHORIZED';
    case HttpStatus.FORBIDDEN:
      return 'FORBIDDEN';
    case HttpStatus.NOT_FOUND:
      return 'NOT_FOUND';
    case HttpStatus.CONFLICT:
      return 'CONFLICT';
    case HttpStatus.INTERNAL_SERVER_ERROR:
      return 'INTERNAL_SERVER_ERROR';
    default:
      return 'HTTP_ERROR';
  }
}

function normalizeErrorCode(value?: string): string | null {
  if (!value) {
    return null;
  }

  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}
