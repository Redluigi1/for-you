/*
  Everything personal lives here. Edit freely, then refresh.

  {her}  -> replaced with her name below
  {me}   -> your name
  {n}    -> how many languages are on the tree
  ~~like this~~ in the letter -> gets written, then crossed out by hand
  "[[tally]]" in the letter -> the tally-mark block
*/
window.CONFIG = {
  // her name or what you call her. it also gets written across the sky at the end, so keep it short.
  her: "you",
  // your name, the way she'd say it
  me: "ayush",
  // how many times you two have broken up. be honest, it's funnier that way.
  breakups: 6,
  // whatsapp number with country code, digits only, e.g. "919876543210".
  // leave it empty and the "text him" button just won't show.
  phone: "",
  // the text that gets pre-typed for her when she taps "text him"
  replyText: "okay fine. come here.",

  // change this number and the tree grows in a different shape
  seed: 7,

  intro: [
    "hi {her}.",
    "i know you're still upset with me.",
    "you don't have to reply to anything. just stay for a minute.",
  ],

  captions: {
    rain: "it's been raining here since we fought.",
    bottle: "something's floating in. tap it.",
    grow: "press and hold anywhere. it grows while you hold.",
    growKeep: "keep holding, it's not done.",
    grown: "that's {n}. all the ones i could find.",
    explore: "drag to look around. tap any word to read it.",
    gold: "the gold ones say something else.",
  },

  // the letter. one string = one paragraph.
  // the second line is the one that matters most: swap "for how i talked to you"
  // for the actual thing you did, in plain words. she'll know if it's vague.
  letter: [
    "hey {her},",
    "i'm sorry ~~if you felt~~ ~~that it came out like that~~ for how i talked to you. ~~but you also~~",
    "okay, no 'but'. that's the whole sentence.",
    "i know what we are. we fight, we break up, we come back, and then we do it all again. i know it's not exactly healthy and i'm not going to pretend a website fixes it.",
    "[[tally]]",
    "the last one is the only number i'm actually sure about.",
    "i want us to fight less. i'll go first.",
    "anyway, i made you a small place. it's raining there right now (sorry, that part is on me too). there's a tree in it that only knows how to say one thing, in {n} languages, because one language clearly wasn't working for me.",
    "go grow it.",
  ],
  signoff: "{me}",
  tally: ["times we broke up", "times we came back", "times i stopped loving you"],

  // gold leaves. tapping one shows one of these instead of just the translation.
  // write small real things only you two would get. delete lines you don't want.
  memories: [
    "[write a memory here, like the first place you two went]",
    "[something she does that you secretly love]",
    "[an inside joke, just the punchline]",
    "[the thing you think about when you can't sleep]",
    "[what you'd do tomorrow if she says yes]",
  ],

  notYetReply: "okay. no rush. i'll be here, and so will the tree.",

  // after she says yes
  skyText: "{her}",
  end: {
    line1: "hi.",
    line2: "i missed you.",
    button: "text him",
    foot: "made by {me}, for {her}",
  },
};
