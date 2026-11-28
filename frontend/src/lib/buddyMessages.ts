import { localCalendarDay } from './streak';
import { studyNow } from './studyClock';

const messages = {
  streakExtended: [
    'You showed up again! Another day on the streak.',
    'Another day of practice in the books. I’m proud of you!',
    'Your streak grew today. Thanks for studying with me!',
    'You kept your streak going! Take a moment to enjoy that little win.',
  ],
  bonusRound: [
    'You hit your goal and still made time for more practice. Nice work!',
    'That was extra practice after a goal you’d already reached. I’m proud of you!',
    'You gave those ideas another workout today. Well done on the bonus round!',
    'You came back for a little more practice after finishing your goal. That’s worth celebrating!',
  ],
  chapterGoal: [
    'You reached 100% for this chapter today. I’m proud of the work you put in!',
    'Daily goal complete! Take a breather or pick another chapter when you’re ready.',
    'Look at that full ring! You reached today’s goal for this chapter.',
    'You made it to today’s goal. That’s a good moment to pause and see what stuck.',
  ],
  anotherChapterGoal: [
    'Another chapter at 100% today! I’m proud of how far you went.',
    'You reached today’s goal in this chapter too. Nicely done!',
    'You filled another chapter ring today. That was great extra practice.',
    'Another goal in the same day! You’ve made time for some good extra practice.',
  ],
  streakSecured: [
    'Your streak is secured for today. Pick another chapter if you feel like practicing more.',
    'Today already counts! Want to revisit something tricky?',
    'You’ve kept your streak going today. Feel free to stop here or try a bonus round.',
    'Today’s practice is on the streak. There’s room for more if you’re still curious!',
  ],
  streakPending: [
    'Reach today’s goal in a chapter to keep your streak going. I’m rooting for you!',
    'Want to keep the flame going? Pick a chapter and work toward today’s goal.',
    'Your streak is waiting for today’s practice. We can take it one card at a time.',
    'One chapter goal keeps your streak going today. Start wherever you’d like!',
  ],
  streakNotStarted: [
    'Reach today’s goal in a chapter to start your streak. Let’s give it a go!',
    'Ready for day one? Pick a chapter and try a few cards with me.',
    'Every streak starts with a first day. Reach a chapter goal when you’re ready.',
    'Pick a chapter you’d like to practice. Its daily goal is your first step toward a streak.',
  ],
} as const;

export function dailyBuddyMessage(kind: keyof typeof messages, now = studyNow()) {
  const options = messages[kind];
  const day = localCalendarDay(now);
  return options[((day % options.length) + options.length) % options.length];
}
