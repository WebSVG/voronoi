//! What the browser calls: `room(n)` gives a place for n bytes, `go(n)` works on them and says how long the answer
//! is, `answer()` says where it is. One job at a time, as each worker has its own copy of the module.

use std::cell::RefCell;

thread_local! {
    static JOB: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static ANSWER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut u8 {
    JOB.with_borrow_mut(|j| {
        j.clear();
        j.resize(n, 0);
        j.as_mut_ptr()
    })
}
#[no_mangle]
pub extern "C" fn go() -> usize {
    let a = JOB.with_borrow(|j| crate::run(j));
    ANSWER.with_borrow_mut(|o| {
        *o = a;
        o.len()
    })
}
#[no_mangle]
pub extern "C" fn answer() -> *const u8 {
    ANSWER.with_borrow(|o| o.as_ptr())
}
