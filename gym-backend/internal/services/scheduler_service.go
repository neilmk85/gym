package services

import (
	"log/slog"
	"time"

	"gym-backend/internal/repositories"
	"gym-backend/internal/utils"
)

// SchedulerService runs periodic background jobs (renewal reminders, birthday wishes, etc.).
type SchedulerService struct {
	subRepo     repositories.SubscriptionRepository
	memberRepo  repositories.MemberRepository
	whatsappSvc WhatsAppService
	logger      *slog.Logger
}

func NewSchedulerService(
	subRepo repositories.SubscriptionRepository,
	memberRepo repositories.MemberRepository,
	whatsappSvc WhatsAppService,
	logger *slog.Logger,
) *SchedulerService {
	return &SchedulerService{
		subRepo:     subRepo,
		memberRepo:  memberRepo,
		whatsappSvc: whatsappSvc,
		logger:      logger,
	}
}

// Start launches all background jobs. Call once at server startup.
func (s *SchedulerService) Start() {
	go s.runDaily(s.sendRenewalReminders, "renewal-reminders")
	go s.runDaily(s.sendBirthdayWishes, "birthday-wishes")
}

// runDaily runs the given job every day at 9 AM server time.
func (s *SchedulerService) runDaily(job func(), name string) {
	next := nextDailyRun(time.Now())
	for {
		time.Sleep(time.Until(next))
		s.logger.Info("scheduler: running job", "job", name)
		job()
		// Count on from the slot just run too, so a clock step cannot run it twice.
		after := time.Now()
		if after.Before(next) {
			after = next
		}
		next = nextDailyRun(after)
	}
}

// nextDailyRun is the first 9 AM after the given time. A restart earlier in the
// day must still run that day.
func nextDailyRun(after time.Time) time.Time {
	next := time.Date(after.Year(), after.Month(), after.Day(), 9, 0, 0, 0, after.Location())
	if !next.After(after) {
		next = next.AddDate(0, 0, 1)
	}
	return next
}

// sendBirthdayWishes sends birthday WhatsApp messages to all active members whose birthday is today.
func (s *SchedulerService) sendBirthdayWishes() {
	members, err := s.memberRepo.FindMembersWithBirthdayOn(utils.NowInIndia())
	if err != nil {
		s.logger.Error("scheduler: failed to fetch birthday members", "err", err)
		return
	}
	for _, m := range members {
		phone := m.User.Phone
		if phone == "" {
			continue
		}
		memberName := m.User.FirstName
		if m.User.LastName != "" {
			memberName += " " + m.User.LastName
		}
		s.whatsappSvc.SendBirthdayWish(phone, memberName)
		s.logger.Info("scheduler: birthday wish sent", "member_id", m.ID)
	}
}

// sendRenewalReminders sends WhatsApp reminders for memberships expiring in 7 and 3 days.
func (s *SchedulerService) sendRenewalReminders() {
	for _, days := range []int{7, 3} {
		subs, err := s.subRepo.FindExpiringInDays(days)
		if err != nil {
			s.logger.Error("scheduler: failed to fetch expiring subscriptions", "days", days, "err", err)
			continue
		}
		for _, sub := range subs {
			phone := sub.Member.User.Phone
			if phone == "" {
				continue
			}
			memberName := sub.Member.User.FirstName
			if sub.Member.User.LastName != "" {
				memberName += " " + sub.Member.User.LastName
			}
			planName := sub.Plan.Name
			if planName == "" {
				planName = "Membership"
			}
			renewalPrice := sub.Plan.RenewalPrice
			if renewalPrice == 0 {
				renewalPrice = sub.Plan.PriceAmount
			}
			s.whatsappSvc.SendRenewalReminder(phone, memberName, planName, renewalPrice, sub.EndDate)
			s.logger.Info("scheduler: renewal reminder sent", "member_id", sub.MemberID, "days", days)
		}
	}
}
