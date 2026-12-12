package bg.koshiyam.app.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PreferenceRulesTest {
    @Test
    fun childStagesMirrorTheWebAndThePlanner() {
        assertEquals("child", Children.stage(3, null))
        assertEquals("toddler", Children.stage(1, null))
        assertEquals("baby", Children.stage(0, 6))
        assertEquals("milk_only", Children.stage(0, 5))
        assertEquals("milk_only", Children.stage(0, null))
    }

    @Test
    fun addingAndRemovingChildrenKeepsMonthsAlignedWithAges() {
        // A web-saved 8-month-old; the user removes the child, adds one back and makes it a newborn.
        val removed = Children.resize(listOf(0), listOf(8), 0)
        assertEquals(emptyList<Int>() to emptyList<Int>(), removed)
        val added = Children.resize(removed.first, removed.second, 1)
        assertEquals(listOf(Children.DEFAULT_AGE) to listOf(0), added)
        val newborn = Children.withAge(added.first, added.second, 0, 0)
        assertEquals(listOf(0) to listOf(0), newborn)
        assertEquals("milk_only", Children.stage(newborn.first[0], newborn.second[0]))
    }

    @Test
    fun changingAnAgeForgetsThatChildsMonthsOnly() {
        val (ages, months) = Children.withAge(listOf(0, 0), listOf(8, 9), 1, 1)
        assertEquals(listOf(0, 1), ages)
        assertEquals(listOf(8, 0), months)
    }

    @Test
    fun monthsAreStoredOnlyUnderOneYearAndAlwaysOnePerChild() {
        assertEquals(listOf(7, 0, 0), Children.aligned(listOf(0, 4, 0), listOf(7, 5)))
        assertEquals(listOf(11), Children.aligned(listOf(0), listOf(40)))
    }

    @Test
    fun aBabyOrToddlerNeedsTheNoticeBeforeTheHouseholdStepCompletes() {
        assertFalse(PreferenceRules.householdStepComplete(listOf(2), listOf(0), childNotice = false))
        assertFalse(PreferenceRules.householdStepComplete(listOf(0), listOf(7), childNotice = false))
        assertTrue(PreferenceRules.householdStepComplete(listOf(0), listOf(7), childNotice = true))
        assertTrue(PreferenceRules.householdStepComplete(listOf(0, 8), listOf(3, 0), childNotice = false))
    }

    @Test
    fun allergiesNeedTheUsersOwnConsent() {
        assertTrue(PreferenceRules.allergiesStepComplete(emptyList(), healthConsent = false))
        assertFalse(PreferenceRules.allergiesStepComplete(listOf("nuts"), healthConsent = false))
        assertTrue(PreferenceRules.allergiesStepComplete(listOf("nuts"), healthConsent = true))
    }
}
