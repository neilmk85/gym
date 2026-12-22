package models

import "time"

const (
	PlanTypeBasic     = "basic"
	PlanTypeStandard  = "standard"
	PlanTypePremium   = "premium"
	PlanTypeCorporate = "corporate"
	PlanTypeTrial     = "trial"
)

type Plan struct {
	ID          uint   `gorm:"primaryKey;autoIncrement" json:"id"`
	FacilityID  uint   `gorm:"not null;index" json:"facility_id"`
	Name        string `gorm:"size:100;not null" json:"name"`
	Description string `gorm:"type:text" json:"description,omitempty"`
	Type           string `gorm:"type:enum('basic','standard','premium','corporate','trial');default:standard" json:"type"`
	MemberCategory string `gorm:"type:enum('individual','couple','group');default:individual" json:"member_category"`
	Gender         string `gorm:"type:enum('any','male','female');default:any" json:"gender"`
	MinMembers     int    `gorm:"default:1" json:"min_members"`
	MaxMembers     int    `gorm:"default:1" json:"max_members"`
	ActivityType   string `gorm:"type:enum('all','gym','swimming','yoga','zumba','bollyfit','functional');default:all" json:"activity_type"`

	IsOffer         bool       `gorm:"default:false" json:"is_offer"`
	OfferLabel      string     `gorm:"size:100" json:"offer_label,omitempty"`
	OfferValidUntil *time.Time `gorm:"type:date" json:"offer_valid_until,omitempty"`
	OriginalPrice   float64    `gorm:"type:decimal(10,2);default:0" json:"original_price,omitempty"`

	BillingPeriodDays    int     `gorm:"not null;default:30" json:"billing_period_days"`
	FreeMonths           int     `gorm:"default:0" json:"free_months"`                     // extra months granted on top of billing period
	PriceAmount          float64 `gorm:"type:decimal(10,2);not null" json:"price_amount"`
	RenewalPrice         float64 `gorm:"type:decimal(10,2);default:0" json:"renewal_price"` // 0 = same as price_amount
	Currency             string  `gorm:"size:3;default:INR" json:"currency"`
	MaxDiscountPercent   float64 `gorm:"type:decimal(5,2);default:0" json:"max_discount_percent"` // 0–100

	// Features
	MaxClassesPerMonth    *int        `json:"max_classes_per_month,omitempty"`
	MaxPTSessionsPerMonth *int        `json:"max_pt_sessions_per_month,omitempty"`
	IncludedClassTypes    StringSlice `gorm:"type:text" json:"included_class_types,omitempty"` // class types free with this plan
	SteamBathPerMonth     *int        `json:"steam_bath_per_month,omitempty"`                  // nil = not included
	GroupClassAccess      bool        `gorm:"default:true" json:"group_class_access"`
	PTAccess              bool `gorm:"default:false" json:"pt_access"`
	LockerAccess          bool `gorm:"default:true" json:"locker_access"`
	FacilityAccess        bool `gorm:"default:true" json:"facility_access"`
	GymFloorAccess        bool `gorm:"default:true" json:"gym_floor_access"`
	CardioSectionAccess   bool `gorm:"default:true" json:"cardio_section_access"`

	AutoRenew              bool `gorm:"default:true" json:"auto_renew"`
	GracePeriodDays        int  `gorm:"default:3" json:"grace_period_days"`
	CancellationNoticeDays int  `gorm:"default:7" json:"cancellation_notice_days"`

	IsActive     bool `gorm:"default:true;index" json:"is_active"`
	DisplayOrder int  `gorm:"default:0" json:"display_order"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	SwitchedOff []string `gorm:"-" json:"-"` // see switched_off.go
}
