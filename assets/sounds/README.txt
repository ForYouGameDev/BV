Put your sound files in this folder (ogg, mp3 or wav). The file name decides when it plays.

PLAYS NOW
  step_grass  step_stone  step_sand  step_wood   footsteps, by the block under your feet
  step                                            fallback footstep for any surface without its own
  block_break  block_place                        breaking / placing a block
  jump  land                                      jumping, and landing after a fall
  splash                                          entering water
  water                                           loops while you are in water
  music_menu                                      loops on the main menu
  ui_click                                        menu and hotbar buttons

MORE THAN ONE VERSION (random pick each time)
  step_grass_1.ogg  step_grass_2.ogg  step_grass_3.ogg ... any number, same for every sound above.

NOT USED YET (the features come in later milestones; files are harmless until then)
  craft  furnace  hurt  eat  rain  thunder  wind  birds  forest  night

Missing files are fine; that sound is just silent. Keep effects short (under ~1 s) and small.
Loops (water, music_menu) should be seamless. Volume: Pause menu slider.
Run `npm run build` (GitHub Actions does it for you); it lists the files in index.json.
