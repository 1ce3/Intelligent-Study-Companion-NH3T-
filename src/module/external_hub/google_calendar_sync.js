/**
 * Google Calendar OAuth 2.0 Export & 1-2 Day Reminder Dispatcher (Pure Node ESM)
 * Path: src/module/external_hub/google_calendar_sync.js
 *
 * - Exports approved study_events to Google Calendar with 1-day & 2-day reminders.
 * - Uses HMAC-signed CSRF `state` token on OAuth callbacks.
 * - Computes deterministic 1-2 day ahead deadline & session reminders.
 */

import { formatLocalDate, timeToMinutes, minutesToTime } from '../planner/weekly_scheduler.js';

const GOOGLE_AUTH_BASE = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CALENDAR_API = 'https://www.googleapis.com/calendar/v3';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

export function buildGoogleOAuthUrl({
  clientId = process.env.GOOGLE_CLIENT_ID,
  redirectUri = process.env.GOOGLE_REDIRECT_URI || 'http://127.0.0.1:8000/api/calendar/google/callback',
  state = '',
} = {}) {
  if (!clientId) return null;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: CALENDAR_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `${GOOGLE_AUTH_BASE}?${params.toString()}`;
}

export async function exchangeGoogleAuthCode({
  code,
  clientId = process.env.GOOGLE_CLIENT_ID,
  clientSecret = process.env.GOOGLE_CLIENT_SECRET,
  redirectUri = process.env.GOOGLE_REDIRECT_URI || 'http://127.0.0.1:8000/api/calendar/google/callback',
} = {}) {
  if (!clientId || !clientSecret) {
    throw new Error('Google Calendar OAuth is not configured (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).');
  }
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) throw new Error(`Google token exchange failed (${res.status})`);
  const json = await res.json();
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token || null,
    expires_at: new Date(Date.now() + Number(json.expires_in || 3600) * 1000).toISOString(),
  };
}

export function toGoogleCalendarEvent(ev, timeZone = 'Asia/Ho_Chi_Minh') {
  const startMin = timeToMinutes(ev.time || '09:00');
  const endMin = Math.min(23 * 60 + 59, startMin + Number(ev.minutes || 45));
  return {
    summary: ev.course ? `[${ev.course}] ${ev.title}` : ev.title,
    description: ev.description || `Study session (${ev.kind || 'study'}) planned by Intelligent Study Companion.`,
    start: { dateTime: `${ev.date}T${ev.time || '09:00'}:00`, timeZone },
    end: { dateTime: `${ev.date}T${minutesToTime(endMin)}:00`, timeZone },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 1440 }, // 1 day before
        { method: 'popup', minutes: 2880 }, // 2 days before
      ],
    },
  };
}

export async function exportEventsToGoogleCalendar({
  accessToken,
  calendarId = 'primary',
  events = [],
  timeZone = 'Asia/Ho_Chi_Minh',
  fetchImpl = fetch,
}) {
  if (!accessToken) throw new Error('Google Calendar is not connected for this user.');
  const synced = [];
  const failed = [];

  for (const ev of events) {
    if (ev.status === 'done') continue;
    const payload = toGoogleCalendarEvent(ev, timeZone);
    try {
      const res = await fetchImpl(
        `${GOOGLE_CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      if (!res.ok) failed.push({ event_id: ev.id, status: res.status });
      else {
        const created = await res.json();
        synced.push({ event_id: ev.id, google_event_id: created.id, html_link: created.htmlLink || null });
      }
    } catch (err) {
      failed.push({ event_id: ev.id, error: err.message });
    }
  }
  return { synced, failed };
}

export function computeUpcomingReminders(events = [], { todayStr = formatLocalDate(), windowDays = 2 } = {}) {
  const todayMs = Date.parse(`${todayStr}T00:00:00Z`);
  const reminders = [];

  for (const ev of events) {
    if (!ev || ev.status === 'done' || !ev.date) continue;
    const evMs = Date.parse(`${ev.date}T00:00:00Z`);
    if (Number.isNaN(evMs)) continue;
    const diffDays = Math.round((evMs - todayMs) / 86400000);

    if (diffDays >= 0 && diffDays <= windowDays) {
      reminders.push({
        event_id: ev.id,
        title: ev.title,
        course: ev.course,
        kind: ev.kind,
        date: ev.date,
        time: ev.time || '09:00',
        days_until: diffDays,
        urgency: diffDays <= 1 ? 'high' : 'medium',
        message:
          diffDays === 0
            ? `${ev.title} is today at ${ev.time || '09:00'}`
            : diffDays === 1
              ? `Reminder (1 day ahead): ${ev.title} tomorrow at ${ev.time || '09:00'}`
              : `Reminder (${diffDays} days ahead): ${ev.title} on ${ev.date}`,
      });
    }
  }

  return reminders.sort((a, b) => a.days_until - b.days_until || a.time.localeCompare(b.time));
}
