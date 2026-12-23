package utils

import "time"

// TodayUTC returns the start of today in UTC.
func TodayUTC() time.Time {
	now := time.Now().UTC()
	return time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
}

// india is fixed at UTC+5:30, which has no daylight saving.
var india = time.FixedZone("IST", 5*60*60+30*60)

// NowInIndia is the current time where the gym is, whatever the server's zone.
func NowInIndia() time.Time {
	return InIndia(time.Now())
}

// InIndia is a moment as the gym's clocks show it, for text members read and
// for working out which day it falls on.
func InIndia(t time.Time) time.Time {
	return t.In(india)
}

// IndiaDay is the moment a date written as YYYY-MM-DD begins at the gym.
func IndiaDay(date string) (time.Time, error) {
	return time.ParseInLocation("2006-01-02", date, india)
}
