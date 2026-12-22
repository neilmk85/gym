package models

import "gorm.io/gorm"

// GORM swaps a false for the column's `default:true` when it inserts a row, so a
// "no" that was asked for gets stored as "yes". Models a request can switch off
// list those columns in SwitchedOff, and AfterCreate writes them again inside the
// insert's own transaction.

// ExplicitNo lists the columns a request set to false, as opposed to left out.
func ExplicitNo(fields map[string]*bool) []string {
	var columns []string
	for column, value := range fields {
		if value != nil && !*value {
			columns = append(columns, column)
		}
	}
	return columns
}

func writeFalse(tx *gorm.DB, row any, columns []string) error {
	if len(columns) == 0 {
		return nil
	}
	values := make(map[string]any, len(columns))
	for _, column := range columns {
		values[column] = false
	}
	return tx.Model(row).UpdateColumns(values).Error
}

func (p *Plan) AfterCreate(tx *gorm.DB) error         { return writeFalse(tx, p, p.SwitchedOff) }
func (c *Class) AfterCreate(tx *gorm.DB) error        { return writeFalse(tx, c, c.SwitchedOff) }
func (s *Subscription) AfterCreate(tx *gorm.DB) error { return writeFalse(tx, s, s.SwitchedOff) }
func (c *LoyaltyConfig) AfterCreate(tx *gorm.DB) error {
	return writeFalse(tx, c, c.SwitchedOff)
}
func (p *NotificationPreference) AfterCreate(tx *gorm.DB) error {
	return writeFalse(tx, p, p.SwitchedOff)
}
