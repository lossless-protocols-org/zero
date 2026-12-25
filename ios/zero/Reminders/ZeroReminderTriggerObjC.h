// What ZeroReminders.mm calls on ZeroReminderTrigger (ios/ZeroShared/ReminderTrigger.swift,
// @objc(ZeroReminderTrigger)): its whole Objective-C surface, declared by hand, as
// ZeroWidgetStoreObjC.h does for the widget store (the generated zero-Swift.h drags in the
// app delegate's headers). The Swift class is found by its Objective-C name at link time.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface ZeroReminderTrigger : NSObject
+ (NSDateComponents *)componentsForFireAtMs:(double)fireAtMs;
@end

NS_ASSUME_NONNULL_END
