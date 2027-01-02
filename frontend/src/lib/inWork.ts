/**
 * Student features taken off the result page until it is decided how they should work. Their components stay, with their
 * tests; set true to bring one back (then enable SimilarPracticeE2eTest, and the clicks in CommunicationE2eTest). `whyWrong`
 * also hides the teacher's list of these questions on Acasă.
 */
export const READY: { whyWrong: boolean; similarPractice: boolean } = {
  whyWrong: false,
  similarPractice: false,
}
