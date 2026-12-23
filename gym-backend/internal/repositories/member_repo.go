package repositories

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"

	"gym-backend/internal/models"
	"gym-backend/internal/utils"
)

type MemberRepository interface {
	Create(member *models.Member) error
	FindByID(id uint) (*models.Member, error)
	FindByUserID(userID uint) (*models.Member, error)
	Update(member *models.Member) error
	List(req utils.PageRequest, facilityID *uint) ([]*models.Member, int64, error)
	UpdateStatus(memberID uint, status string) error
	UpdateCurrentSubscription(memberID uint, planID, subID *uint) error
	NextMemberCode(facilityID uint) (string, error)
	FindMembersWithBirthdayOn(date time.Time) ([]*models.Member, error)
	FindAllActive() ([]*models.Member, error)
	FindActiveWithNoActiveSub() ([]*models.Member, error)
	AssignTrainer(memberID uint, trainerID *uint) error
	UpdateDeviceUserID(memberID uint, deviceUserID *string) error
	FindAllWithDeviceUserID() ([]*models.Member, error)
	FindByDeviceUserID(deviceUserID string) (*models.Member, error)
	GetMaxNumericDeviceUserID() (uint32, error)
	FindByMemberCode(memberCode string) (*models.Member, error)
}

type memberRepository struct {
	db *gorm.DB
}

func NewMemberRepository(db *gorm.DB) MemberRepository {
	return &memberRepository{db: db}
}

func (r *memberRepository) Create(member *models.Member) error {
	return r.db.Create(member).Error
}

func (r *memberRepository) FindByID(id uint) (*models.Member, error) {
	var m models.Member
	err := r.db.Preload("User").Preload("Facility").
		Where("id = ?", id).First(&m).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &m, nil
}

func (r *memberRepository) FindByUserID(userID uint) (*models.Member, error) {
	var m models.Member
	err := r.db.Preload("User").Preload("Facility").
		Where("user_id = ?", userID).First(&m).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &m, nil
}

func (r *memberRepository) Update(member *models.Member) error {
	return r.db.Save(member).Error
}

func (r *memberRepository) List(req utils.PageRequest, facilityID *uint) ([]*models.Member, int64, error) {
	query := r.db.Model(&models.Member{}).Preload("User").Preload("CurrentSubscription.Plan")

	if facilityID != nil {
		query = query.Where("members.facility_id = ?", *facilityID)
	}
	if s, ok := req.Filters["status"]; ok && s != "" {
		query = query.Where("members.membership_status = ?", s)
	}
	if tid, ok := req.Filters["trainer_id"]; ok && tid != "" {
		query = query.Where("members.assigned_trainer_id = ?", tid)
	}
	if from, ok := req.Filters["joined_from"]; ok && from != "" {
		query = query.Where("members.joined_date >= ?", from)
	}
	if to, ok := req.Filters["joined_to"]; ok && to != "" {
		query = query.Where("members.joined_date <= ?", to)
	}
	if pid, ok := req.Filters["plan_id"]; ok && pid != "" {
		query = query.Where("members.current_plan_id = ?", pid)
	}
	if req.Search != "" {
		like := "%" + strings.ToLower(req.Search) + "%"
		query = query.Joins("JOIN users ON users.id = members.user_id").
			Where("LOWER(users.first_name) LIKE ? OR LOWER(users.last_name) LIKE ? OR LOWER(users.email) LIKE ? OR LOWER(members.member_code) LIKE ? OR users.phone LIKE ?",
				like, like, like, like, like)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var members []*models.Member
	if err := req.Apply(query).Find(&members).Error; err != nil {
		return nil, 0, err
	}

	// For members with no current_subscription_id set, fall back to their
	// most recent active subscription so the list always shows plan + expiry.
	missingIDs := make([]uint, 0)
	for _, m := range members {
		if m.CurrentSubscription == nil {
			missingIDs = append(missingIDs, m.ID)
		}
	}
	if len(missingIDs) > 0 {
		var subs []*models.Subscription
		r.db.Preload("Plan").
			Where("member_id IN ? AND status IN ('active','paused')", missingIDs).
			Order("end_date DESC").
			Find(&subs)
		subMap := make(map[uint]*models.Subscription)
		for _, s := range subs {
			if _, exists := subMap[s.MemberID]; !exists {
				subMap[s.MemberID] = s
			}
		}
		for _, m := range members {
			if m.CurrentSubscription == nil {
				if sub, ok := subMap[m.ID]; ok {
					m.CurrentSubscription = sub
				}
			}
		}
	}

	return members, total, nil
}

func (r *memberRepository) UpdateStatus(memberID uint, status string) error {
	return r.db.Model(&models.Member{}).
		Where("id = ?", memberID).
		Update("membership_status", status).Error
}

func (r *memberRepository) UpdateCurrentSubscription(memberID uint, planID, subID *uint) error {
	return r.db.Model(&models.Member{}).
		Where("id = ?", memberID).
		Updates(map[string]interface{}{
			"current_plan_id":         planID,
			"current_subscription_id": subID,
		}).Error
}

func (r *memberRepository) NextMemberCode(facilityID uint) (string, error) {
	// Extract the highest numeric suffix from any SF-NNNN code, then increment.
	// This continues cleanly after imported members (SF-1 … SF-1664).
	var maxNum int
	r.db.Raw(`
		SELECT COALESCE(MAX(CAST(SUBSTRING(member_code, 4) AS UNSIGNED)), 0)
		FROM members
		WHERE member_code REGEXP '^SF-[0-9]+$'
	`).Scan(&maxNum)
	return fmt.Sprintf("SF-%d", maxNum+1), nil
}

// FindMembersWithBirthdayOn returns active members whose date_of_birth month and
// day match the given date (year-agnostic).
func (r *memberRepository) FindMembersWithBirthdayOn(date time.Time) ([]*models.Member, error) {
	month := date.Month()
	day := date.Day()

	var members []*models.Member
	err := r.db.
		Joins("JOIN users ON users.id = members.user_id").
		Where("members.membership_status = ?", models.MemberStatusActive).
		Where("users.date_of_birth IS NOT NULL").
		Where("MONTH(users.date_of_birth) = ? AND DAY(users.date_of_birth) = ?", int(month), day).
		Preload("User").
		Find(&members).Error
	return members, err
}

// FindAllActive returns all members with active status (for bulk notifications).
func (r *memberRepository) FindAllActive() ([]*models.Member, error) {
	var members []*models.Member
	err := r.db.Preload("User").
		Where("membership_status = ?", models.MemberStatusActive).
		Find(&members).Error
	return members, err
}

// FindActiveWithNoActiveSub returns members whose membership_status is active
// but who have no subscription with status='active' and end_date >= now.
func (r *memberRepository) FindActiveWithNoActiveSub() ([]*models.Member, error) {
	var members []*models.Member
	err := r.db.
		Where("membership_status = ?", models.MemberStatusActive).
		Where("id NOT IN (?)",
			r.db.Model(&models.Subscription{}).
				Select("member_id").
				Where("status = ? AND end_date >= NOW()", models.SubStatusActive),
		).
		Find(&members).Error
	return members, err
}

// AssignTrainer sets or clears the assigned trainer for a member.
func (r *memberRepository) AssignTrainer(memberID uint, trainerID *uint) error {
	return r.db.Model(&models.Member{}).
		Where("id = ?", memberID).
		Update("assigned_trainer_id", trainerID).Error
}

// UpdateDeviceUserID sets or clears the biometric device user ID for a member.
func (r *memberRepository) UpdateDeviceUserID(memberID uint, deviceUserID *string) error {
	return r.db.Model(&models.Member{}).
		Where("id = ?", memberID).
		Update("device_user_id", deviceUserID).Error
}

// FindAllWithDeviceUserID returns all members that have a device_user_id set.
func (r *memberRepository) FindAllWithDeviceUserID() ([]*models.Member, error) {
	var members []*models.Member
	err := r.db.Where("device_user_id IS NOT NULL").Find(&members).Error
	return members, err
}

// GetMaxNumericDeviceUserID returns the highest purely-numeric device_user_id in the DB.
func (r *memberRepository) GetMaxNumericDeviceUserID() (uint32, error) {
	var maxID uint32
	err := r.db.Raw(
		"SELECT COALESCE(MAX(CAST(device_user_id AS UNSIGNED)), 0) FROM members WHERE device_user_id IS NOT NULL AND device_user_id REGEXP '^[0-9]+$'",
	).Scan(&maxID).Error
	return maxID, err
}

// FindByMemberCode returns the member with the given member_code (e.g. "SF-1279").
func (r *memberRepository) FindByMemberCode(memberCode string) (*models.Member, error) {
	var m models.Member
	err := r.db.Preload("User").Preload("Facility").
		Where("member_code = ?", memberCode).First(&m).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &m, nil
}

// FindByDeviceUserID returns the member linked to a biometric device user ID.
func (r *memberRepository) FindByDeviceUserID(deviceUserID string) (*models.Member, error) {
	var m models.Member
	err := r.db.Preload("User").Preload("CurrentSubscription.Plan").Where("device_user_id = ?", deviceUserID).First(&m).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &m, nil
}
