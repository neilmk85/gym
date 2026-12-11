package services

import (
	"log/slog"
	"time"

	"gym-backend/internal/repositories"
)

// SchedulerService runs periodic background jobs (renewal reminders, etc.).
type SchedulerService struct {
	subRepo     repositories.SubscriptionRepository
	whatsappSvc WhatsAppService
	logger      *slog.Logger
}

func NewSchedulerService(
	subRepo repositories.SubscriptionRepository,
	whatsappSvc WhatsAppService,
	logger *slog.Logger,
) *SchedulerService {
	return &SchedulerService{
		subRepo:     subRepo,
		whatsappSvc: whatsappSvc,
		logger:      logger,
	}
}

// Start launches all background jobs. Call once at server startup.
func (s *SchedulerService) Start() {
	go s.runDaily(s.sendRenewalReminders, "renewal-reminders")
}

// runDaily runs the given job once per day, starting at the next midnight.
func (s *SchedulerService) runDaily(job func(), name string) {
	for {
		now := time.Now()
		next := time.Date(now.Year(), now.Month(), now.Day()+1, 9, 0, 0, 0, now.Location()) // 9 AM next day
		time.Sleep(time.Until(next))
		s.logger.Info("scheduler: running job", "job", name)
		job()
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
