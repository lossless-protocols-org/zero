/**
 * M-002 (run 2026-12-25, Moto): Settings > Licences showed each licence in its file's own lines,
 * wrapped at 70 to 80 columns and indented for a terminal. The phone wrapped each of those lines
 * again, so sentences broke mid-way into short ragged lines with stray indents. The screen now
 * joins the lines the file's wrap broke and drops the indent; nothing but white space changes.
 */
import notices from '../../../../src/constants/notices.json';
import {flowLicenceText} from '../../../../src/features/settings/licenceText';

const words = (text: string) => text.split(/\s+/).filter(Boolean);

it('joins the lines of a wrapped paragraph and drops the indent', () => {
  const apache = [
    '      "License" shall mean the terms and conditions for use, reproduction,',
    '      and distribution as defined by Sections 1 through 9 of this document.',
    '',
    '      "Licensor" shall mean the copyright owner or entity authorized by',
    '      the copyright owner that is granting the License.',
  ].join('\n');
  expect(flowLicenceText(apache)).toBe(
    [
      '"License" shall mean the terms and conditions for use, reproduction, and distribution as defined by Sections 1 through 9 of this document.',
      '',
      '"Licensor" shall mean the copyright owner or entity authorized by the copyright owner that is granting the License.',
    ].join('\n'),
  );
});

it('keeps titles, copyright holders and a short last line on their own lines', () => {
  const text = [
    '                                 Apache License',
    '                           Version 2.0, January 2004',
    '                        http://www.apache.org/licenses/',
    '',
    'Copyright (c) 2014-present Sebastian McKenzie and other contributors',
    'Copyright (c) 2015 Another Holder with a long enough name to be wrapped',
    'All rights reserved.',
  ].join('\n');
  expect(flowLicenceText(text)).toBe(
    [
      'Apache License',
      'Version 2.0, January 2004',
      'http://www.apache.org/licenses/',
      '',
      'Copyright (c) 2014-present Sebastian McKenzie and other contributors',
      'Copyright (c) 2015 Another Holder with a long enough name to be wrapped',
      'All rights reserved.',
    ].join('\n'),
  );
});

it('starts each list item on its own line and joins its wrapped lines to it', () => {
  const text = [
    'Redistribution and use in source and binary forms, with or without',
    'modification, are permitted provided that the following conditions are met:',
    '    a) The work must carry prominent notices stating that you modified',
    '    it, and giving a relevant date.',
    '    (b) Redistributions in binary form must reproduce the above copyright',
    '    notice.',
    ' 1. Redistributions of source code must retain the above copyright notice,',
    '    this list of conditions and the following disclaimer.',
    '  * Neither the name of the copyright holder nor the names of its',
    '    contributors may be used.',
  ].join('\n');
  expect(flowLicenceText(text).split('\n')).toEqual([
    'Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:',
    'a) The work must carry prominent notices stating that you modified it, and giving a relevant date.',
    '(b) Redistributions in binary form must reproduce the above copyright notice.',
    '1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.',
    '* Neither the name of the copyright holder nor the names of its contributors may be used.',
  ]);
});

it('leaves laid-out lines as they are: rules, library lists, tables and commented blocks', () => {
  const text = [
    'Additional permission under GNU GPL version 3 section 7',
    '-------------------------------------------------------',
    'com.google.android.gms:play-services-basement 18.9.0 (Google Play build only)',
    'com.google.android.gms:play-services-location 19.0.0 (Google Play build only)',
    'Folly 2024.11.18.00, inside com.facebook.react:react-android',
    'fast_float 8.0.0, inside com.facebook.react:react-android',
    'Written by:       Philip Hazel of the University of Cambridge',
    'Email local part: ph10',
    '# The Google Chrome software developed by Google is licensed under',
    '# the BSD license. Other software included in this distribution is',
  ].join('\n');
  expect(flowLicenceText(text)).toBe(text);
});

it('does not join a wrapped line that begins "copyright" in the middle of a sentence to nothing', () => {
  const text =
    'whether in Source or Object form, made available under the License, as indicated by a\ncopyright notice.';
  expect(flowLicenceText(text)).toBe(
    'whether in Source or Object form, made available under the License, as indicated by a copyright notice.',
  );
});

it('starts anew after a line that ends in a colon, and keeps each library with its parts on one line', () => {
  const text = [
    'Open-source parts Google lists inside these libraries:',
    'com.android.billingclient:billing 9.1.0: Android SDK Platforms, AndroidX activity library, Dagger',
    'com.google.android.gms:play-services-base 18.5.0: AndroidX annotation library, Guava JDK7, Kotlin',
    '',
    'Redistribution and use in source and binary forms are permitted provided that:',
    'the above copyright notice is kept in every copy of the source code.',
  ].join('\n');
  expect(flowLicenceText(text)).toBe(text);
});

it('joins prose that happens to name a version', () => {
  const text =
    'Version 2.8.0 and every earlier version, and every commit made before this\nnotice was added, were published under the BSD 2-Clause License.';
  expect(flowLicenceText(text)).toBe(text.replace('\n', ' '));
});

it('keeps one blank line between paragraphs and none at the ends', () => {
  expect(flowLicenceText('\n\nMIT License\n\n\n\nPermission is hereby granted\n\n')).toBe(
    'MIT License\n\nPermission is hereby granted',
  );
});

it('changes only white space in every bundled notice, and shortens none', () => {
  expect(notices.entries.length).toBeGreaterThan(50);
  for (const entry of notices.entries) {
    expect(words(flowLicenceText(entry.text))).toEqual(words(entry.text));
  }
});

it('leaves no hard-wrapped prose in the bundled Apache and GPL texts', () => {
  const apache = notices.entries.find(entry => entry.text.includes('TERMS AND CONDITIONS FOR USE, REPRODUCTION'));
  const flowed = flowLicenceText(apache?.text ?? '');
  expect(flowed).toContain(
    '"License" shall mean the terms and conditions for use, reproduction, and distribution as defined by Sections 1 through 9 of this document.',
  );
  expect(flowed.split('\n').some(line => line.startsWith(' '))).toBe(false);
});
